import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// 1×1 transparent PNG for map tiles
const TILE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
)
const ROUTE = {
  coordinates: [
    [73.02, 26.24],
    [74.5, 26.6],
    [75.79, 26.91],
  ],
  distance_m: 327_712,
  duration_s: 14_880,
}

async function mockNetwork(page: Page, opts: { routeStatus?: number } = {}) {
  const routeRequests: unknown[] = []
  await page.route('**/*.tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: TILE }))
  await page.route('https://nominatim.openstreetmap.org/**', (r) => {
    const url = new URL(r.request().url())
    if (url.pathname.startsWith('/reverse'))
      return r.fulfill({ json: { display_name: 'Clicked Street, Clicked Town, Somewhere' } })
    const q = url.searchParams.get('q') ?? ''
    return r.fulfill({ json: q === 'Nowhereville' ? [] : [{ lat: q === 'Jaipur' ? '26.91' : '26.24', lon: '74.0' }] })
  })
  await page.route('**/route', (r) => {
    routeRequests.push(r.request().postDataJSON())
    if (opts.routeStatus) return r.fulfill({ status: opts.routeStatus, json: { error: 'No drivable route connects these points.' } })
    return r.fulfill({ json: ROUTE })
  })
  return routeRequests
}

async function openPlanner(page: Page) {
  const toggle = page.locator('#mobile-toggle')
  if ((await toggle.isVisible()) && (await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click()
}

test('loads without console errors (CSP, SRI, scripts)', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(e.message))
  await mockNetwork(page)
  await page.goto('/')
  await expect(page.locator('.leaflet-container')).toBeVisible()
  expect(errors).toEqual([])
})

test('clicking two points draws the route with OSRM distance and time', async ({ page }) => {
  const requests = await mockNetwork(page)
  await page.goto('/')
  const map = page.locator('#map')
  const box = (await map.boundingBox())!
  await map.click({ position: { x: box.width * 0.6, y: box.height * 0.4 } })
  await map.click({ position: { x: box.width * 0.8, y: box.height * 0.6 } })

  await expect(page.locator('.route-marker')).toHaveCount(2)
  await openPlanner(page)
  await expect(page.locator('#distance-value')).toHaveText('327.7 km')
  await expect(page.locator('#duration-value')).toHaveText('4h 8m')
  await expect(page.locator('#start-input')).toHaveValue('Clicked Street, Clicked Town')
  await expect(page.locator('path.leaflet-interactive')).toHaveCount(2) // glow + line
  expect(requests).toHaveLength(1)
})

test('search keeps the names the user typed', async ({ page }) => {
  await mockNetwork(page)
  await page.goto('/')
  await openPlanner(page)
  await page.getByLabel('Start location', { exact: true }).fill('Jodhpur')
  await page.getByLabel('Destination', { exact: true }).fill('Jaipur')
  await page.getByLabel('Destination', { exact: true }).press('Enter') // Enter searches
  await openPlanner(page)
  await expect(page.locator('#distance-value')).toHaveText('327.7 km')
  await expect(page.getByLabel('Start location', { exact: true })).toHaveValue('Jodhpur')
  await expect(page.getByLabel('Destination', { exact: true })).toHaveValue('Jaipur')
})

test('unknown place and server errors are shown', async ({ page }) => {
  await mockNetwork(page, { routeStatus: 404 })
  await page.goto('/')
  await openPlanner(page)
  await page.getByLabel('Start location', { exact: true }).fill('Nowhereville')
  await page.getByLabel('Destination', { exact: true }).fill('Jaipur')
  await page.getByRole('button', { name: 'Search' }).click()
  await expect(page.locator('#toast-message')).toHaveText('Could not find "Nowhereville"')

  await page.getByLabel('Start location', { exact: true }).fill('Jodhpur')
  await page.getByRole('button', { name: 'Search' }).click()
  await expect(page.locator('#toast-message')).toHaveText('No drivable route connects these points.')
})

test('swap button works from the keyboard', async ({ page }) => {
  await mockNetwork(page)
  await page.goto('/')
  await openPlanner(page)
  await page.getByLabel('Start location', { exact: true }).fill('Jodhpur')
  await page.getByLabel('Destination', { exact: true }).fill('Jaipur')
  await page.getByRole('button', { name: 'Swap start and destination' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Start location', { exact: true })).toHaveValue('Jaipur')
  await expect(page.getByLabel('Destination', { exact: true })).toHaveValue('Jodhpur')
})

test('mobile planner toggle reports its state', async ({ page }) => {
  await mockNetwork(page)
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto('/')
  const toggle = page.locator('#mobile-toggle')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByLabel('Start location', { exact: true })).toBeVisible()
})

for (const width of [375, 768, 1440]) {
  test(`no horizontal scroll at ${width}px`, async ({ page }) => {
    await mockNetwork(page)
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
}

test('no WCAG A/AA violations', async ({ page }) => {
  await mockNetwork(page)
  await page.goto('/')
  await openPlanner(page)
  await page.waitForTimeout(800)
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([])
})

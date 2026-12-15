/* map.js — RouteX map UI: markers, geocoding (Nominatim) and routes (Flask → OSRM). */

// --- Config ---
const ROUTE_COLOR = '#3b82f6';
const ROUTE_WEIGHT = 6;
const MAP_CENTER = [26.2389, 73.0243]; // Jodhpur
const MOBILE_BREAKPOINT = 768;
const NOMINATIM = 'https://nominatim.openstreetmap.org';

// --- State ---
let mapInstance = null;
let markers = []; // [{ latlng, marker }], index 0 = start (A), 1 = destination (B)
let routeLayer = null;
let geocodeToken = 0; // bumps on reset so late reverse-geocode replies are ignored
let isRouting = false;

const $ = (id) => document.getElementById(id);
const isMobile = () => window.innerWidth <= MOBILE_BREAKPOINT;

document.addEventListener('DOMContentLoaded', () => {
  initMap();
  setupEventListeners();
  if (isMobile()) setSidebarOpen(false); // show the map first on phones
});

function initMap() {
  mapInstance = L.map('map', { center: MAP_CENTER, zoom: 10, zoomControl: false, minZoom: 3, maxZoom: 18 });
  L.control.zoom({ position: 'bottomright' }).addTo(mapInstance);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  }).addTo(mapInstance);
  mapInstance.on('click', (e) => handleMapClick(e.latlng));
}

function setupEventListeners() {
  $('swap-btn').addEventListener('click', swapLocations);
  $('find-btn').addEventListener('click', findPath);
  $('search-btn').addEventListener('click', searchByName);
  $('locate-btn').addEventListener('click', useMyLocation);
  $('reset-btn').addEventListener('click', () => resetSelection(true));
  $('mobile-toggle').addEventListener('click', () => setSidebarOpen(!$('sidebar').classList.contains('open')));

  // Enter in "start" moves to "destination" (or searches if it's filled); Enter in "destination" searches.
  $('search-form').addEventListener('submit', (e) => e.preventDefault());
  $('start-input').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if ($('end-input').value.trim()) searchByName();
    else $('end-input').focus();
  });
  $('end-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') searchByName();
  });

  mapInstance.on('dragstart', () => {
    if (isMobile()) setSidebarOpen(false);
  });
}

// --- Markers ---

function handleMapClick(latlng) {
  if (markers.length >= 2) {
    resetSelection(false);
    showToast('New route: start point set');
  }
  addMarker(latlng, markers.length);
  if (markers.length === 2) findPath();
}

/** Add marker A (index 0) or B (index 1). Without a name, the input is filled by reverse geocoding. */
function addMarker(latlng, index, name) {
  const isStart = index === 0;
  const icon = L.divIcon({
    className: `route-marker ${isStart ? 'route-marker--start' : 'route-marker--end'}`,
    html: isStart ? 'A' : 'B',
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
  const marker = L.marker(latlng, { icon, keyboard: false, title: isStart ? 'Start point' : 'Destination' })
    .addTo(mapInstance)
    .bindTooltip(isStart ? 'Start point' : 'Destination', {
      direction: 'top',
      offset: [0, -10],
      className: 'custom-tooltip',
    });
  markers[index] = { latlng, marker };

  const input = $(isStart ? 'start-input' : 'end-input');
  if (name) input.value = name;
  else reverseGeocode(latlng, input);
}

// --- Geocoding (Nominatim; max 1 request/second per its usage policy) ---

async function reverseGeocode(latlng, input) {
  const token = geocodeToken;
  try {
    const url = `${NOMINATIM}/reverse?format=json&lat=${latlng.lat}&lon=${latlng.lng}&zoom=14`;
    const res = await fetch(url, { headers: { 'Accept-Language': navigator.language || 'en' } });
    if (!res.ok) return;
    const data = await res.json();
    if (token !== geocodeToken || !data?.display_name) return; // selection changed meanwhile
    input.value = data.display_name.split(',').slice(0, 2).join(',').trim();
  } catch {
    // The coordinates still work for routing; the input just stays empty.
  }
}

async function geocode(query) {
  const res = await fetch(`${NOMINATIM}/search?format=json&limit=1&q=${encodeURIComponent(query)}`);
  if (!res.ok) throw new Error('Location search is unavailable right now. Try clicking the map instead.');
  const data = await res.json();
  if (!data.length) throw new Error(`Could not find "${query}"`);
  return L.latLng(parseFloat(data[0].lat), parseFloat(data[0].lon));
}

async function searchByName() {
  const startName = $('start-input').value.trim();
  const endName = $('end-input').value.trim();
  if (!startName || !endName) {
    showToast('Please enter both locations', 'error');
    return;
  }

  showLoading(true, 'Searching locations...');
  try {
    const start = await geocode(startName);
    const end = await geocode(endName);
    clearMapLayers();
    addMarker(start, 0, startName);
    addMarker(end, 1, endName);
    mapInstance.fitBounds(L.latLngBounds(start, end), { padding: [50, 50] });
    await findPath();
  } catch (error) {
    showToast(error.message, 'error');
  } finally {
    showLoading(false);
  }
}

// --- Routing ---

async function findPath() {
  if (markers.length < 2) {
    showToast('Please select 2 points on the map', 'error');
    return;
  }
  if (isRouting) return;
  isRouting = true;
  $('find-btn').disabled = true;
  showLoading(true, 'Calculating route...');

  const [a, b] = markers;
  try {
    const response = await fetch('/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ start: [a.latlng.lng, a.latlng.lat], end: [b.latlng.lng, b.latlng.lat] }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.coordinates) throw new Error(data.error || 'Failed to calculate route');

    drawRoute(data.coordinates);
    $('distance-value').textContent = formatDistance(data.distance_m);
    $('duration-value').textContent = formatDuration(data.duration_s);
    $('instructions').hidden = true;
    $('route-info').classList.add('active');
    if (isMobile()) setSidebarOpen(true);
    showToast('Route found');
  } catch (error) {
    showToast(error.message || 'Failed to calculate route', 'error');
  } finally {
    isRouting = false;
    $('find-btn').disabled = false;
    showLoading(false);
  }
}

function drawRoute(coordinates) {
  if (routeLayer) mapInstance.removeLayer(routeLayer);
  const line = { type: 'LineString', coordinates };
  const style = (weight, opacity) => ({ color: ROUTE_COLOR, weight, opacity, lineCap: 'round', lineJoin: 'round' });
  // Glow first so the solid line is drawn on top of it.
  routeLayer = L.featureGroup([
    L.geoJSON(line, { style: style(ROUTE_WEIGHT + 6, 0.3) }),
    L.geoJSON(line, { style: style(ROUTE_WEIGHT, 0.85) }),
  ]).addTo(mapInstance);

  const sidebarWidth = isMobile() ? 0 : $('sidebar').offsetWidth + 40;
  mapInstance.fitBounds(routeLayer.getBounds(), { paddingTopLeft: [sidebarWidth, 20], paddingBottomRight: [20, 20] });
}

// --- Actions ---

function resetSelection(announce) {
  clearMapLayers();
  $('start-input').value = '';
  $('end-input').value = '';
  $('route-info').classList.remove('active');
  $('instructions').hidden = false;
  if (announce) showToast('Selection reset');
}

function clearMapLayers() {
  geocodeToken += 1;
  markers.forEach((m) => mapInstance.removeLayer(m.marker));
  markers = [];
  if (routeLayer) {
    mapInstance.removeLayer(routeLayer);
    routeLayer = null;
  }
}

function swapLocations() {
  const startName = $('start-input').value;
  const endName = $('end-input').value;
  const points = markers.map((m) => m.latlng).reverse();

  clearMapLayers();
  if (points.length === 2) {
    addMarker(points[0], 0, endName);
    addMarker(points[1], 1, startName);
    findPath();
  } else {
    $('start-input').value = endName;
    $('end-input').value = startName;
    if (points.length === 1) addMarker(points[0], 0, endName || undefined);
  }
}

function useMyLocation() {
  if (!navigator.geolocation) {
    showToast('Geolocation is not supported by your browser', 'error');
    return;
  }
  showLoading(true, 'Finding your location...');
  navigator.geolocation.getCurrentPosition(
    (position) => {
      showLoading(false);
      const latlng = L.latLng(position.coords.latitude, position.coords.longitude);
      if (markers.length >= 2) resetSelection(false);
      addMarker(latlng, markers.length);
      mapInstance.setView(latlng, 14);
      showToast('Location acquired');
      if (markers.length === 2) findPath();
    },
    () => {
      showLoading(false);
      showToast('Unable to retrieve your location', 'error');
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
  );
}

// --- Formatting ---

function formatDistance(meters) {
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
}

function formatDuration(seconds) {
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

// --- UI helpers ---

function setSidebarOpen(open) {
  $('sidebar').classList.toggle('open', open);
  const toggle = $('mobile-toggle');
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Hide route planner' : 'Show route planner');
}

function showLoading(show, text = 'Loading...') {
  const overlay = $('loading-overlay');
  if (show) overlay.querySelector('span').textContent = text;
  overlay.classList.toggle('active', show);
}

let toastTimeout;
function showToast(message, type = 'success') {
  const toast = $('toast');
  $('toast-message').textContent = message;
  toast.classList.toggle('error', type === 'error');
  $('toast-icon').textContent = type === 'error' ? '!' : '✓';
  toast.classList.add('show');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toast.classList.remove('show'), 3500);
}

// Exported for unit tests (no effect in the browser).
if (typeof module !== 'undefined') module.exports = { formatDistance, formatDuration };

# RouteX: A Web-Based Shortest-Path Finder on OpenStreetMap — Audit, Hardening and Verification

**Project report** · Kathan Zula · December 2026
Repository: `kathanCodes/GoogleMaps_Prototype` · Live: https://routex-gps-prototype.onrender.com

---

## Abstract

RouteX is a small web application that computes driving routes between two points on an interactive map. A Flask backend proxies routing requests to the Open Source Routing Machine (OSRM), and a Leaflet frontend handles map display, geocoding and interaction. The prototype worked on its "happy path" but was audited here against the standards expected of a public web service. The audit found sixteen issues. The most significant:
- Unvalidated input crashed the server (HTTP 500) and was inserted directly into the upstream URL.
- The upstream call had no timeout.
- The travel time shown to users was not a routing result but distance divided by an assumed 50 km/h.
- Several controls were unusable without a mouse.

All issues were fixed while keeping the original design. The server now validates input, handles upstream failures and returns OSRM's real distance and duration. The page runs under a strict Content Security Policy. 47 automated tests (27 server, 20 browser, including an accessibility scan) run in continuous integration. In a live check, the Jodhpur–Jaipur route was reported as 327.7 km and about 4 h 8 min, OSRM's own figures; the previous version would have shown about 6 h 33 min for the same distance at its assumed 50 km/h.

## 1. Introduction

### 1.1 Background

Finding the shortest or fastest path in a road network is a classic graph problem. Dijkstra's algorithm solves it on small graphs [1], but continental road networks need speed-up techniques. OSRM uses contraction hierarchies and multi-level Dijkstra to answer queries in milliseconds [2][3]. RouteX builds on these open services, with OpenStreetMap data [4], OSRM routing and Nominatim geocoding [5], to offer a familiar "Google Maps-style" route planner without proprietary APIs or API keys.

### 1.2 Objectives

1. Let a user choose two locations by clicking, searching by name or using GPS.
2. Display the fastest driving route with its distance and estimated travel time.
3. Behave predictably for invalid input and when public services fail or throttle.
4. Be accessible, responsive and secure enough for a public deployment, at no hosting cost.

### 1.3 Scope

This report covers the system's design, the audit of the original version, the fixes and improvements, the test strategy, and the deployment. It does not cover building a custom routing engine; routing is delegated to OSRM by design.

## 2. System Overview

### 2.1 Architecture

```mermaid
flowchart LR
    UI[Browser: Leaflet + map.js] -- tiles --> T[(OSM tiles)]
    UI -- geocode --> N[Nominatim]
    UI -- "POST /route" --> F[Flask on Render]
    F -- "GET /route/v1/driving" --> O[OSRM]
```

*Figure 1. Components and data flow.*

The browser loads map tiles from OpenStreetMap and calls Nominatim directly for forward geocoding (name → coordinates) and reverse geocoding (coordinates → name). Routing requests go to the Flask server. It validates them, calls OSRM with a timeout, caches the result, and returns the route geometry (GeoJSON), distance in metres and duration in seconds.

### 2.2 Request handling

For `POST /route`, the server:
1. parses the JSON body and checks that `start` and `end` are each two finite numbers within longitude ±180° and latitude ±90°, and that they differ;
2. formats the coordinates to six decimals (about 0.1 m) and requests `/route/v1/driving/{lng,lat};{lng,lat}?overview=full&geometries=geojson` from OSRM over HTTPS with a 10-second timeout;
3. classifies the response:
   - `NoRoute`/`NoSegment` → 404;
   - OSRM input errors → 400;
   - a snapped waypoint more than 10 km from the requested point → 404;
   - 429 → 503;
   - timeouts → 504;
   - other failures → 502;
4. caches successful results (LRU, 256 entries), so repeated requests don't load the public server.

## 3. Features and Current Status

| Feature                         | Before audit                                      | Now |
| ------------------------------- | ------------------------------------------------- | --- |
| Click two points to route       | Working                                           | Working; third click starts a new route cleanly |
| Search by place name            | Working, but typed names were overwritten         | Working; typed names kept |
| GPS location                    | Working (5 s high-accuracy timeout often failed)  | Working; 10 s timeout, cached position allowed |
| Route distance                  | Haversine sum over the polyline (approximate)     | OSRM's network distance |
| Travel time                     | Distance ÷ assumed 50 km/h                        | OSRM's duration estimate |
| Swap / reset                    | Swap only by mouse; swap with one point ignored   | Keyboard-operable; works with one or two points |
| Error messages                  | Generic, or none for server crashes               | Specific per failure type |
| Mobile layout                   | Working                                           | Working; toggle state exposed to assistive technology |
| Live deployment                 | Working (Render free)                             | Working; health check added |

## 4. Issues Identified and Resolutions

| #  | Issue                                                                                                          | Severity | Resolution |
| -- | -------------------------------------------------------------------------------------------------------------- | -------- | ---------- |
| 1  | Missing or malformed `start`/`end` raised `KeyError`/`TypeError` → HTTP 500 (confirmed on the live site).        | High     | Strict validation → 400 with a message. |
| 2  | Raw client values were interpolated into the OSRM URL path.                                                     | High     | Only validated floats, formatted to fixed precision, reach the URL. |
| 3  | No timeout on the OSRM request: a slow upstream could block a Gunicorn worker indefinitely.                     | High     | 10 s timeout; 504 on expiry. |
| 4  | Upstream errors (non-JSON body, 429, 5xx) raised exceptions → 500.                                              | Medium   | Classified into 400/404/502/503/504. |
| 5  | Travel time was computed as distance / 50 km/h, misleading on motorways and in cities.                          | Medium   | Use OSRM's `duration` (and `distance`). |
| 6  | OSRM silently snaps far-off points (e.g. at sea) to a distant road, producing meaningless or 0 m routes.        | Medium   | Reject waypoints snapped more than 10 km. |
| 7  | Searching by name replaced the user's text with reverse-geocoded names; late replies could overwrite new input. | Low      | Use typed names; ignore stale reverse-geocode replies. |
| 8  | `debug=True` when run directly (the Werkzeug debugger allows code execution if exposed).                        | Medium   | Debugger only with `FLASK_DEBUG=1`; binds to 127.0.0.1. |
| 9  | CORS open to all origins, although the UI is same-origin.                                                       | Low      | `flask-cors` removed. |
| 10 | No security headers; Leaflet loaded from a CDN without integrity checks.                                         | Medium   | CSP, `nosniff`, referrer and permissions policies; SRI hashes verified against the CDN files. |
| 11 | Swap control was a `<div>` (not focusable); inputs had no labels; toasts and results not announced.             | Medium   | Real `<button>`, visually hidden labels, `aria-live` regions, `aria-expanded` on the mobile toggle, focus rings. |
| 12 | Inline `onclick` handlers and inline marker styles (incompatible with a strict CSP).                            | Low      | Event listeners and CSS classes. |
| 13 | Route glow layer drawn above the route line, washing it out.                                                    | Low      | Glow drawn first. |
| 14 | A third map click showed "Only two points allowed", immediately replaced by "Selection reset".                  | Low      | Single clear message; new route starts. |
| 15 | `render.yaml` pinned Python 3.10 (end of life October 2026) and used the deprecated `env` key.                   | Low      | Python 3.14.10, `runtime` key, health check. |
| 16 | README advertised a Docker setup with no Dockerfile and a dark map theme that had been replaced; no tests or CI. | Low      | Dockerfile added; documentation rewritten; tests and CI added. |

## 5. Industry Expectations and Improvements Implemented

| Expectation                                 | Implementation |
| ------------------------------------------- | -------------- |
| Defensive API design                        | Input validation, upstream timeouts, error classification, health endpoint |
| Responsible use of shared public services   | Caching, identifying User-Agent, documented usage limits, configurable `OSRM_URL` |
| Secure delivery                             | CSP restricted to the origins in use; SRI for third-party scripts; no debugger in production |
| Accessibility (WCAG 2.2 AA)                 | Labelled controls, keyboard operation, live regions, focus visibility, reduced-motion support |
| Automated verification                      | pytest, Playwright, axe-core; GitHub Actions on two Python versions plus a container smoke test |
| Reproducibility                             | Pinned dependencies, `.python-version`, Dockerfile, `.env.example` |
| Documentation                               | README, SETUP (how to run), this report |

## 6. Testing and Evaluation

### 6.1 Method

Server tests replace the HTTP session's `get` with a fake that records calls and returns prepared responses, so every upstream failure mode can be reproduced offline. Browser tests run the real Flask app in Chromium (desktop and Pixel 7 profiles), while map tiles, Nominatim and `/route` are intercepted. This makes them deterministic and independent of public services. One test fails on any console error, which also catches CSP or SRI violations. Finally, the server was run under Gunicorn against the real OSRM service.

### 6.2 Coverage

| Area                | Tests | Examples |
| ------------------- | ----- | -------- |
| Routing endpoint    | 4     | geometry, distance and duration returned; HTTPS URL, parameters and timeout; caching |
| Input validation    | 12    | no/invalid JSON, missing fields, strings, booleans, NaN, out of range, identical points |
| Upstream failures   | 9     | timeout, connection error, 429, non-JSON, NoRoute, empty routes, 5xx, InvalidUrl, far snap |
| Page and headers    | 2     | page renders with SRI; CSP and other headers present, no CORS |
| Browser (×2 devices)| 10    | no console errors; click-to-route with correct stats; search keeps names; error toasts; keyboard swap; mobile toggle state; no horizontal scroll at 375/768/1440 px; axe WCAG 2 A/AA |

### 6.3 Results

- 27/27 server tests and 20/20 browser tests pass; Ruff and ESLint report no issues; `npm audit` reports 0 vulnerabilities.
- Live OSRM check: Jodhpur → Jaipur returned 3,178 route points, **327.7 km** and **4.13 h**. The previous version would have shown 6.55 h for the same distance at its fixed 50 km/h.
- Points at sea now return 404 with an explanation, instead of a route of 0 m.
- During testing, the public OSRM server was found to reject coordinates written as exactly `0,0` with `InvalidUrl`. This is now reported to the user as a 400 with a hint to move the point.

## 7. Deployment

The application runs on a Render free web service: Gunicorn with two workers, a 30-second request timeout, and a health check on `/healthz`. The blueprint in `render.yaml` describes the service. Free instances sleep after 15 minutes of inactivity, so the first request after idling takes 30–60 seconds; a cold start of 22 s was measured during the audit. The upgraded code is on the `upgrade/industry-standard` branch. The live service deploys `main`, so it will pick up these changes when the branch is merged. At that point the service's dashboard `PYTHON_VERSION` setting (which overrides the repository) should be updated to 3.14.10.

## 8. Limitations and Future Work

- **Dependence on public demo services.** OSRM's demo server and Nominatim have fair-use limits and no availability guarantee. A production deployment should self-host OSRM (which also enables walking and cycling profiles) and cache geocoding on the server.
- **Single-process cache.** The LRU cache is per worker and lost on restart; a shared cache such as Redis would serve multiple workers.
- **No turn-by-turn guidance or alternatives.** OSRM can provide `steps` and `alternatives`; the UI does not yet display them.
- **Map accessibility.** The controls are accessible, but choosing points still requires a pointer or search; a keyboard crosshair mode would close that gap.
- **No server-side rate limiting.** Caching reduces load, but a per-client limit would protect the upstream quota under abuse.

## References

1. E. W. Dijkstra. "A note on two problems in connexion with graphs." *Numerische Mathematik* 1, 269–271, 1959.
2. R. Geisberger, P. Sanders, D. Schultes and D. Delling. "Contraction Hierarchies: Faster and Simpler Hierarchical Routing in Road Networks." *WEA*, 2008.
3. D. Luxen and C. Vetter. "Real-time routing with OpenStreetMap data." *ACM SIGSPATIAL GIS*, 2011. https://project-osrm.org
4. OpenStreetMap contributors. https://www.openstreetmap.org · Tile usage policy: https://operations.osmfoundation.org/policies/tiles/
5. Nominatim usage policy. https://operations.osmfoundation.org/policies/nominatim/
6. W3C. *Content Security Policy Level 3* and *Subresource Integrity*. https://www.w3.org/TR/CSP3/ · https://www.w3.org/TR/SRI/
7. W3C. *Web Content Accessibility Guidelines (WCAG) 2.2*, 2023. https://www.w3.org/TR/WCAG22/
8. Leaflet. *Documentation (1.9).* https://leafletjs.com/reference.html

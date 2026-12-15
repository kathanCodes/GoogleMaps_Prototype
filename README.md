# RouteX · Shortest Path Finder

[![CI](https://github.com/kathanCodes/GoogleMaps_Prototype/actions/workflows/ci.yml/badge.svg)](https://github.com/kathanCodes/GoogleMaps_Prototype/actions/workflows/ci.yml)
[![Live on Render](https://img.shields.io/badge/live-render-46e3b7?logo=render&logoColor=white)](https://routex-gps-prototype.onrender.com)
![Python](https://img.shields.io/badge/Python-3.12%20%7C%203.14-3776ab?logo=python&logoColor=white)
![Flask](https://img.shields.io/badge/Flask-3.1-000000?logo=flask)
![Leaflet](https://img.shields.io/badge/Leaflet-1.9-199900?logo=leaflet&logoColor=white)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

An interactive map that finds the driving route between two places, using real OpenStreetMap road data. Click two points or type two place names, and RouteX draws the route and shows its distance and estimated travel time.

**Live:** https://routex-gps-prototype.onrender.com (free instance: the first visit after 15 idle minutes takes up to a minute)

## Features

- **Pick points on the map:** the first click sets the start (A), the second sets the destination (B), and the route is calculated automatically. A third click starts a new route.
- **Search by name:** type cities, landmarks or addresses. They're geocoded with Nominatim, and the names you typed are kept.
- **Use my location:** set a point from the device's GPS.
- **Fastest driving route** from OSRM, the Open Source Routing Machine, with OSRM's own **distance and travel-time** estimates.
- **Swap** start and destination, and **reset** at any time.
- **Clear errors:** unknown places, points in the sea or far from roads, and a busy routing service each get a specific message.
- **Responsive and accessible:** a collapsible planner on phones; labelled inputs, keyboard-operable controls, and announced results (WCAG 2 A/AA checked with axe).
- **Secure by default:** strict Content Security Policy, Leaflet loaded with Subresource Integrity, and validated input on the server.

## Tech stack

| Layer     | Choice                                                         |
| --------- | -------------------------------------------------------------- |
| Backend   | Python · Flask 3 · Gunicorn                                    |
| Map UI    | Leaflet 1.9 · vanilla JavaScript · CSS                         |
| Data      | OpenStreetMap tiles · Nominatim (geocoding) · OSRM (routing)   |
| Testing   | pytest (27 tests) · Playwright + axe-core (20 tests)           |
| Quality   | Ruff · ESLint · GitHub Actions CI                              |
| Hosting   | Render free web service                                        |

## Architecture

```mermaid
flowchart LR
    subgraph Browser
        UI[Leaflet map + sidebar<br/>map.js]
    end
    subgraph Render["Render (free)"]
        F[Flask app<br/>/ · /route · /healthz]
    end
    T[(OSM tile servers)]
    N[Nominatim<br/>geocoding]
    O[OSRM<br/>routing]

    UI -- "map tiles" --> T
    UI -- "place name ⇄ coordinates" --> N
    UI -- "POST /route {start, end}" --> F
    F -- "validated, cached, 10 s timeout" --> O
    O -- "geometry, distance, duration" --> F
    F -- JSON --> UI
```

Routing goes through the Flask server rather than straight from the browser. This gives one place to validate input, apply a timeout and cache, identify the app to OSRM, and turn upstream failures into clear errors.

## Quick start

```bash
git clone https://github.com/kathanCodes/GoogleMaps_Prototype.git
cd GoogleMaps_Prototype
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python app.py                    # http://127.0.0.1:5000
```

Full instructions, Docker, tests and troubleshooting: **[SETUP.md](SETUP.md)**.

## API

| Method | Path       | Body / response |
| ------ | ---------- | --------------- |
| GET    | `/`        | The map UI |
| POST   | `/route`   | `{"start": [lng, lat], "end": [lng, lat]}` → `{"coordinates": [[lng, lat], …], "distance_m": 327712.0, "duration_s": 14880.0}` |
| GET    | `/healthz` | `{"status": "ok"}` |

Errors return `{"error": "…"}`:
- 400: invalid input.
- 404: no route, or a point is more than 10 km from a road.
- 502/503/504: the routing service failed, is busy, or timed out.

## Project structure

```
GoogleMaps_Prototype/
├── app.py               # Flask app: UI, /route proxy to OSRM, validation, headers
├── templates/index.html # page markup
├── static/
│   ├── map.js           # map, markers, geocoding, routing, UI state
│   ├── style.css        # glassmorphism sidebar, responsive layout
│   └── favicon.svg
├── tests/
│   ├── test_app.py      # pytest: validation, OSRM failures, caching, headers
│   └── e2e/             # Playwright + axe (mocked tiles, Nominatim, /route)
├── docs/REPORT.md       # project report
├── render.yaml          # Render blueprint (free plan)
├── Dockerfile
└── SETUP.md             # how to run
```

## Testing

```bash
pytest && ruff check . && ruff format --check .       # backend
npm ci && npm run lint && npm run test:e2e             # browser (needs Python deps installed)
```

CI runs both, on Python 3.12 and 3.14, and also builds and health-checks the Docker image.

## Deployment

The app is deployed as a **Render free web service** (`routex-gps-prototype`) using [`render.yaml`](render.yaml). The service:
- builds with `pip install -r requirements.txt`;
- starts with Gunicorn;
- has a health check at `/healthz`;
- needs no environment variables other than the Python version.

A Dockerfile is also provided. See [SETUP.md](SETUP.md#deployment).

## Roadmap

- Turn-by-turn directions (OSRM `steps=true`) and alternative routes.
- Walking and cycling profiles via a self-hosted OSRM (the public demo server only serves driving).
- Search suggestions as you type, kept within Nominatim's usage limits by a server-side cache.
- Shareable route links (start/end in the URL).

## Documentation

- [SETUP.md](SETUP.md): install, run, test, deploy, troubleshoot.
- [docs/REPORT.md](docs/REPORT.md): project report (design, audit, fixes, testing, limitations).

## License

[MIT](LICENSE). Map data © OpenStreetMap contributors (ODbL). Routing by OSRM; geocoding by Nominatim.

## Author

**Kathan Zula** · [GitHub @kathanCodes](https://github.com/kathanCodes)

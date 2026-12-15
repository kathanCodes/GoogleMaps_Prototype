# Setup

How to install, run, test and deploy RouteX. For an overview, see the [README](README.md).

## Requirements

| Tool    | Version | Needed for                                    |
| ------- | ------- | --------------------------------------------- |
| Python  | 3.12+   | the app (3.12 and 3.14 tested in CI)          |
| Node.js | 20+     | only the browser tests and JavaScript linting |
| Docker  | any     | optional, to run the container image          |

The app needs internet access: map tiles, geocoding and routing come from public OpenStreetMap services.

## Install

```bash
git clone https://github.com/kathanCodes/GoogleMaps_Prototype.git
cd GoogleMaps_Prototype
python -m venv .venv
source .venv/bin/activate              # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt    # or requirements.txt for runtime only
npm ci                                 # optional: browser tests and linting
```

## Configure

Nothing is required. Optional environment variables (see [`.env.example`](.env.example)):

| Variable         | Default                            | Purpose                                               |
| ---------------- | ---------------------------------- | ----------------------------------------------------- |
| `OSRM_URL`       | `https://router.project-osrm.org`  | Routing server. Use your own for real traffic.        |
| `OSRM_TIMEOUT_S` | `10`                               | Seconds to wait for OSRM before returning 504         |
| `PORT`           | `5000`                             | Port for `python app.py` and the Docker image         |
| `FLASK_DEBUG`    | unset                              | `1` turns on the Flask debugger. Never in production. |

## Run

### Development

```bash
python app.py                      # http://127.0.0.1:5000
FLASK_DEBUG=1 python app.py        # with auto-reload and debugger
```

### Production-like

```bash
gunicorn app:app --bind 0.0.0.0:5000 --workers 2 --timeout 30
```

### Docker

```bash
docker build -t routex .
docker run --rm -p 5000:5000 routex
```

## Tests

| Command                  | What it checks                                                      |
| ------------------------ | ------------------------------------------------------------------- |
| `pytest`                 | 27 backend tests; OSRM is faked, no network needed                  |
| `ruff check .`           | Python lint                                                         |
| `ruff format --check .`  | Python formatting                                                   |
| `npm run lint`           | ESLint on `static/*.js`                                             |
| `npm run test:e2e`       | 20 Playwright tests (desktop + Pixel 7) including an axe scan       |

The browser tests start the Flask app themselves with `python -m flask --app app run --port 5056`. If your Python is in a virtual environment, either activate it first or run `PYTHON=.venv/bin/python npm run test:e2e`. First time only: `npx playwright install chromium`.

## Deployment

### Render (free)

The service `routex-gps-prototype` already exists on the free plan and deploys the `main` branch automatically on every push.

To create it from scratch: Render dashboard → **New → Blueprint** → this repository. [`render.yaml`](render.yaml) sets:
- the free plan;
- build: `pip install -r requirements.txt`;
- start: `gunicorn app:app …`;
- health check: `/healthz`;
- Python 3.14.10.

**After merging the upgrade branch:** the existing service has `PYTHON_VERSION` set in its dashboard, which overrides the repository. In **Environment**, change it to `3.14.10`, or delete it so `.python-version` (3.14) is used. Python 3.10 reached end of life in October 2026.

Free-plan behaviour: the service sleeps after 15 idle minutes, and the next visit wakes it in roughly 30–60 seconds.

### Usage limits of the public services

- **OSRM demo server:** fair use only; "no heavy usage". The app caches identical requests and sends an identifying User-Agent. For real traffic, run your own OSRM and set `OSRM_URL`.
- **Nominatim:** at most 1 request per second and no autocomplete. The UI makes one request per click or search.
- **OSM tiles:** fair use, with attribution displayed on the map.

## Troubleshooting

| Symptom                                               | Cause / fix                                                                 |
| ----------------------------------------------------- | --------------------------------------------------------------------------- |
| Live site takes a minute to load                      | Render free instance waking up. Wait.                                       |
| "The routing service is busy" / "took too long"       | Public OSRM is rate-limiting or slow. Retry, or set `OSRM_URL`.             |
| "A point is more than 10 km from any road"            | The point is at sea or in a wilderness area. Move it near a road.           |
| "Could not find …"                                    | Nominatim has no match. Try a more specific name (add the city or country). |
| "Unable to retrieve your location"                    | Location permission denied, or the page isn't on HTTPS/localhost.           |
| Map is grey                                           | Tiles blocked (offline, firewall or ad blocker).                            |
| Playwright: `python: command not found`               | Run `PYTHON=.venv/bin/python npm run test:e2e`.                             |
| Port 5000 busy (macOS AirPlay)                        | `PORT=5050 python app.py`.                                                  |

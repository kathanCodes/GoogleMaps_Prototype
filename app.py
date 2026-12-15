"""
RouteX — shortest driving route between two points.

Flask serves the map UI and proxies routing requests to OSRM, the Open Source
Routing Machine, so the browser never talks to the router directly.

    GET  /         the map UI
    POST /route    {"start": [lng, lat], "end": [lng, lat]}
                   -> {"coordinates": [[lng, lat], ...], "distance_m": float, "duration_s": float}
    GET  /healthz  liveness check for the host
"""

from __future__ import annotations

import logging
import math
import os
from functools import lru_cache
from numbers import Real

import requests
from flask import Flask, jsonify, render_template, request

OSRM_URL = os.getenv("OSRM_URL", "https://router.project-osrm.org").rstrip("/")
OSRM_TIMEOUT_S = float(os.getenv("OSRM_TIMEOUT_S", "10"))
MAX_SNAP_M = 10_000  # reject points further than this from any road (OSRM snaps them otherwise)
USER_AGENT = "RouteX/2.0 (+https://github.com/kathanCodes/GoogleMaps_Prototype)"

# Content Security Policy: only the origins the page actually uses.
CSP = "; ".join(
    [
        "default-src 'self'",
        "script-src 'self' https://unpkg.com",
        "style-src 'self' https://unpkg.com https://fonts.googleapis.com",
        "font-src https://fonts.gstatic.com",
        "img-src 'self' data: https://*.tile.openstreetmap.org https://unpkg.com",
        "connect-src 'self' https://nominatim.openstreetmap.org",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "form-action 'self'",
    ]
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("routex")

app = Flask(__name__)
app.json.sort_keys = False
http = requests.Session()
http.headers["User-Agent"] = USER_AGENT


class RouteError(Exception):
    def __init__(self, message: str, status: int):
        super().__init__(message)
        self.status = status


def parse_point(value: object, name: str) -> tuple[float, float]:
    """Validate a [lng, lat] pair and return it as floats."""
    if not isinstance(value, list | tuple) or len(value) != 2:
        raise RouteError(f"'{name}' must be [longitude, latitude].", 400)
    lng, lat = value
    if not all(isinstance(v, Real) and not isinstance(v, bool) and math.isfinite(v) for v in (lng, lat)):
        raise RouteError(f"'{name}' must contain two numbers.", 400)
    if not (-180 <= lng <= 180 and -90 <= lat <= 90):
        raise RouteError(f"'{name}' is out of range (longitude ±180, latitude ±90).", 400)
    return float(lng), float(lat)


@lru_cache(maxsize=256)
def fetch_route(start: tuple[float, float], end: tuple[float, float]) -> dict:
    """Ask OSRM for the fastest driving route. Cached so repeated requests don't hit the public server."""
    coords = f"{start[0]:.6f},{start[1]:.6f};{end[0]:.6f},{end[1]:.6f}"
    url = f"{OSRM_URL}/route/v1/driving/{coords}"
    try:
        res = http.get(url, params={"overview": "full", "geometries": "geojson"}, timeout=OSRM_TIMEOUT_S)
    except requests.Timeout as exc:
        raise RouteError("The routing service took too long to respond. Try again.", 504) from exc
    except requests.RequestException as exc:
        raise RouteError("The routing service is unreachable right now.", 502) from exc

    if res.status_code == 429:
        raise RouteError("The routing service is busy. Wait a few seconds and try again.", 503)
    try:
        body = res.json()
    except ValueError as exc:
        raise RouteError("The routing service returned an invalid response.", 502) from exc

    # OSRM reports "no route" with code NoRoute/NoSegment (HTTP 400) — a user problem, not a server one.
    if body.get("code") in {"NoRoute", "NoSegment"} or (res.ok and not body.get("routes")):
        raise RouteError("No drivable route connects these points.", 404)
    if body.get("code") in {"InvalidUrl", "InvalidValue", "InvalidQuery", "InvalidInput"}:
        raise RouteError("These coordinates can't be routed. Try moving a point slightly.", 400)
    if not res.ok or body.get("code") != "Ok":
        logger.warning("OSRM error %s: %s", res.status_code, body.get("message"))
        raise RouteError("The routing service could not compute this route.", 502)

    if any(w.get("distance", 0) > MAX_SNAP_M for w in body.get("waypoints", [])):
        raise RouteError("A point is more than 10 km from any road. Pick a point on land near a road.", 404)

    route = body["routes"][0]
    return {
        "coordinates": route["geometry"]["coordinates"],
        "distance_m": route["distance"],
        "duration_s": route["duration"],
    }


@app.get("/")
def home():
    return render_template("index.html")


@app.post("/route")
def get_route():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(error='Send a JSON body: {"start": [lng, lat], "end": [lng, lat]}.'), 400
    try:
        start = parse_point(data.get("start"), "start")
        end = parse_point(data.get("end"), "end")
        if start == end:
            raise RouteError("Start and destination are the same point.", 400)
        return jsonify(fetch_route(start, end))
    except RouteError as exc:
        return jsonify(error=str(exc)), exc.status


@app.get("/healthz")
def healthz():
    return jsonify(status="ok")


@app.after_request
def security_headers(response):
    response.headers.setdefault("Content-Security-Policy", CSP)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=(self)")
    return response


if __name__ == "__main__":
    # Debug mode (with its interactive debugger) only when explicitly requested.
    app.run(host="127.0.0.1", port=int(os.getenv("PORT", "5000")), debug=os.getenv("FLASK_DEBUG") == "1")

"""Tests for the Flask app. OSRM is replaced by a fake so tests run offline."""

from __future__ import annotations

import pytest
import requests

import app as routex

START = [73.0243, 26.2389]  # Jodhpur
END = [75.7873, 26.9124]  # Jaipur
OSRM_OK = {
    "code": "Ok",
    "routes": [
        {
            "geometry": {"type": "LineString", "coordinates": [START, [74.5, 26.6], END]},
            "distance": 336_123.4,
            "duration": 18_250.7,
        }
    ],
}


class FakeResponse:
    def __init__(self, status: int, body=None, text_only: bool = False):
        self.status_code = status
        self.ok = 200 <= status < 300
        self._body = body
        self._text_only = text_only

    def json(self):
        if self._text_only:
            raise ValueError("not JSON")
        return self._body


@pytest.fixture(autouse=True)
def clear_cache():
    routex.fetch_route.cache_clear()
    yield
    routex.fetch_route.cache_clear()


@pytest.fixture
def client():
    routex.app.config["TESTING"] = True
    return routex.app.test_client()


@pytest.fixture
def osrm(monkeypatch):
    """Replace the OSRM call; tests set `osrm.response` or `osrm.error`."""

    class Fake:
        response = FakeResponse(200, OSRM_OK)
        error: Exception | None = None
        calls: list = []

        def get(self, url, params=None, timeout=None):
            self.calls.append((url, params, timeout))
            if self.error:
                raise self.error
            return self.response

    fake = Fake()
    fake.calls = []
    monkeypatch.setattr(routex.http, "get", fake.get)
    return fake


def post(client, body):
    return client.post("/route", json=body)


# ── happy path ──


def test_home_renders(client):
    res = client.get("/")
    assert res.status_code == 200
    assert b"RouteX" in res.data
    assert b'integrity="sha256-' in res.data  # Leaflet is loaded with SRI


def test_route_returns_geometry_distance_and_duration(client, osrm):
    res = post(client, {"start": START, "end": END})
    assert res.status_code == 200
    body = res.get_json()
    assert body["coordinates"][0] == START
    assert body["distance_m"] == pytest.approx(336_123.4)
    assert body["duration_s"] == pytest.approx(18_250.7)


def test_osrm_request_is_https_with_timeout_and_formatted_coords(client, osrm):
    post(client, {"start": START, "end": END})
    url, params, timeout = osrm.calls[0]
    assert url.startswith("https://")
    assert url.endswith("/route/v1/driving/73.024300,26.238900;75.787300,26.912400")
    assert params == {"overview": "full", "geometries": "geojson"}
    assert timeout == routex.OSRM_TIMEOUT_S


def test_identical_requests_are_cached(client, osrm):
    post(client, {"start": START, "end": END})
    post(client, {"start": START, "end": END})
    assert len(osrm.calls) == 1


def test_healthz(client):
    assert client.get("/healthz").get_json() == {"status": "ok"}


# ── validation ──


@pytest.mark.parametrize(
    "body",
    [
        None,
        [],
        {},
        {"start": START},
        {"start": "73,26", "end": END},
        {"start": [73.0], "end": END},
        {"start": ["a", "b"], "end": END},
        {"start": [True, 26.0], "end": END},
        {"start": [200, 26.0], "end": END},
        {"start": [73.0, -95], "end": END},
        {"start": START, "end": START},
    ],
)
def test_invalid_input_is_400_not_500(client, osrm, body):
    res = client.post("/route", json=body) if body is not None else client.post("/route", data="not json")
    assert res.status_code == 400
    assert "error" in res.get_json()
    assert osrm.calls == []


def test_nan_is_rejected(client, osrm):
    res = client.post("/route", data='{"start": [NaN, 1], "end": [1, 2]}', content_type="application/json")
    assert res.status_code == 400


# ── upstream failures ──


@pytest.mark.parametrize(
    ("setup", "status"),
    [
        (lambda o: setattr(o, "error", requests.Timeout()), 504),
        (lambda o: setattr(o, "error", requests.ConnectionError()), 502),
        (lambda o: setattr(o, "response", FakeResponse(429, {})), 503),
        (lambda o: setattr(o, "response", FakeResponse(200, None, text_only=True)), 502),
        (lambda o: setattr(o, "response", FakeResponse(400, {"code": "NoRoute"})), 404),
        (lambda o: setattr(o, "response", FakeResponse(200, {"code": "Ok", "routes": []})), 404),
        (lambda o: setattr(o, "response", FakeResponse(500, {"code": "Error", "message": "boom"})), 502),
        (lambda o: setattr(o, "response", FakeResponse(400, {"code": "InvalidUrl"})), 400),
        (lambda o: setattr(o, "response", FakeResponse(200, {**OSRM_OK, "waypoints": [{"distance": 50_000}]})), 404),
    ],
)
def test_upstream_errors_map_to_http_status(client, osrm, setup, status):
    setup(osrm)
    res = post(client, {"start": START, "end": END})
    assert res.status_code == status
    assert res.get_json()["error"]


# ── headers ──


def test_security_headers(client):
    headers = client.get("/").headers
    assert "frame-ancestors 'none'" in headers["Content-Security-Policy"]
    assert "script-src 'self' https://unpkg.com" in headers["Content-Security-Policy"]
    assert headers["X-Content-Type-Options"] == "nosniff"
    assert "Access-Control-Allow-Origin" not in headers

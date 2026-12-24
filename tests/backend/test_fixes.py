"""Scoring inputs, elevation, and security config. No external API calls."""
import importlib
import os
from datetime import datetime
from unittest.mock import patch

import pytest

from services.map_service import MapService
from services.weather_service import WeatherService

RAW_CURRENT = {
    "main": {"temp": 20, "humidity": 50, "pressure": 1010},
    "weather": [{"main": "Clear", "description": "clear sky", "icon": "01d"}],
    "wind": {"speed": 3},
    "clouds": {"all": 20},
    "visibility": 10000,
    "sys": {"sunrise": 1750000000 - 3600, "sunset": 1750000000 + 3600},
    "timezone": 0,
    "dt": 1750000000,  # June: northern summer
}


def _forecast_raw():
    return {"list": [{
        "dt": 1750000000,
        "main": {"temp": 20, "humidity": 50},
        "weather": [{"main": "Clear", "description": "clear", "icon": "01d"}],
        "wind": {"speed": 3}, "clouds": {"all": 0}, "pop": 0,
    }]}


def _load_app(monkeypatch, **env):
    for k in ("FLASK_DEBUG", "ALLOWED_ORIGINS"):
        monkeypatch.delenv(k, raising=False)
    for k, v in env.items():
        monkeypatch.setenv(k, v)
    monkeypatch.setenv("OPENWEATHER_API_KEY", "dummy")
    import app as app_module
    return importlib.reload(app_module)


# --- scoring ---------------------------------------------------------------
def test_forecast_uv_uses_real_latitude():
    svc = WeatherService("dummy")
    with patch.object(svc, "_get", return_value=_forecast_raw()):
        high = svc.get_forecast(0.0, 10.0)[0]["factors"]["uv_index"]
        polar = svc.get_forecast(70.0, 10.0)[0]["factors"]["uv_index"]
    assert polar < high


def test_current_weather_uses_estimators():
    svc = WeatherService("dummy")
    with patch.object(svc, "_get", return_value=RAW_CURRENT):
        w = svc.get_current_weather(10.0, 10.0)
    expected_uv = svc._estimate_uv_index(20.0, 10.0, datetime.fromtimestamp(RAW_CURRENT["dt"]))
    assert w["uv_index"] == expected_uv
    assert w["pollen"] == svc._estimate_pollen(RAW_CURRENT, 0)
    assert (w["uv_index"], w["pollen"]) != (3, 50)


def test_current_endpoint_flags_estimates(monkeypatch):
    m = _load_app(monkeypatch)
    with patch.object(m.weather_service, "_get", return_value=RAW_CURRENT):
        r = m.app.test_client().get("/api/weather/current?lat=10&lon=10")
    assert r.status_code == 200
    assert r.get_json()["estimated_fields"] == ["uv_index", "pollen"]


# --- elevation -------------------------------------------------------------
def test_elevation_deterministic_and_flagged():
    svc = MapService()
    results = {tuple(svc.get_elevation(46.0, 8.0).items()) for _ in range(50)}
    assert len(results) == 1
    out = svc.get_elevation(46.0, 8.0)
    assert out["estimated"] is True
    assert out["elevation_m"] == 2200  # 2000 + |46-45|*200, no noise


# --- security --------------------------------------------------------------
def test_tile_rejects_unknown_layer(monkeypatch):
    m = _load_app(monkeypatch)
    with patch("app.requests.get") as g:
        r = m.app.test_client().get("/api/weather/tile/evil_layer/1/1/1")
    assert r.status_code == 400
    g.assert_not_called()


def test_tile_allows_ui_layers(monkeypatch):
    m = _load_app(monkeypatch)
    for layer in ("temp_new", "clouds_new", "precipitation_new", "wind_new", "pressure_new"):
        with patch("app.requests.get") as g:
            g.return_value.content = b"png"
            g.return_value.headers = {}
            r = m.app.test_client().get(f"/api/weather/tile/{layer}/1/1/1")
        assert r.status_code == 200


def test_cors_default_and_override(monkeypatch):
    m = _load_app(monkeypatch)
    c = m.app.test_client()
    ok = c.get("/api/weather/tile/bad/1/1/1", headers={"Origin": "http://localhost:8080"})
    bad = c.get("/api/weather/tile/bad/1/1/1", headers={"Origin": "http://evil.example"})
    assert ok.headers.get("Access-Control-Allow-Origin") == "http://localhost:8080"
    assert "Access-Control-Allow-Origin" not in bad.headers
    m = _load_app(monkeypatch, ALLOWED_ORIGINS="https://a.example, https://b.example")
    assert m.ALLOWED_ORIGINS == ["https://a.example", "https://b.example"]


@pytest.mark.parametrize("val,expected", [(None, False), ("0", False), ("1", True), ("true", True)])
def test_debug_from_env(monkeypatch, val, expected):
    m = _load_app(monkeypatch, **({"FLASK_DEBUG": val} if val else {}))
    with patch.object(m.app, "run") as run:
        src = open(m.__file__).read()
        ns = {"__name__": "__main__"}
        # execute only the __main__ block against the loaded module
        block = src[src.index('if __name__ == "__main__"'):]
        exec(block, {**m.__dict__, "__name__": "__main__"})
    assert run.call_args.kwargs["debug"] is expected

"""UV and pollen estimators: deterministic, bounded, flagged as estimated."""
from datetime import datetime

import pytest

from services.weather_service import WeatherService
from utils.redact import redact_secrets

ITEM = {
    "weather": [{"main": "Clear"}],
    "main": {"humidity": 75},
}


@pytest.fixture
def svc():
    return WeatherService(api_key="dummy")


def test_pollen_is_repeatable(svc):
    values = {svc._estimate_pollen(ITEM, 30) for _ in range(200)}
    assert len(values) == 1


def test_pollen_formula(svc):
    # 80 * (1 - 0.3*0.7) * 1.2 (clear) * 1.2 (humidity>70) = 90.9...
    assert svc._estimate_pollen(ITEM, 30) == 91


def test_pollen_never_negative(svc):
    rain = {"weather": [{"main": "Rain"}], "main": {"humidity": 20}}
    assert svc._estimate_pollen(rain, 100) >= 0


def test_uv_repeatable_and_bounded(svc):
    dt = datetime(2025, 6, 21, 12)
    a = svc._estimate_uv_index(0, 0, dt)
    assert a == svc._estimate_uv_index(0, 0, dt)
    for lat in (-90, -30, 0, 30, 90):
        for cloud in (0, 50, 100):
            assert 0 <= svc._estimate_uv_index(cloud, lat, dt) <= 11


def test_forecast_marks_estimates(svc, monkeypatch):
    item = {
        "dt": int(datetime(2025, 6, 21, 13).timestamp()),
        "main": {"temp": 20, "humidity": 50},
        "weather": [{"main": "Clear", "description": "clear sky", "icon": "01d"}],
        "wind": {"speed": 3}, "clouds": {"all": 10}, "pop": 0.1,
    }
    monkeypatch.setattr(svc, "_get", lambda *a, **k: {"list": [item]})
    day = svc.get_forecast(1, 2)[0]
    assert day["estimated_fields"] == ["uv_index", "pollen"]
    assert svc.get_forecast(1, 2)[0]["factors"]["pollen"] == day["factors"]["pollen"]


def test_http_error_does_not_leak_appid(svc, monkeypatch):
    import requests

    def boom(url, **kw):
        raise requests.HTTPError(f"401 for url: {url}?lat=1&appid=SECRETSECRET123")

    monkeypatch.setattr(requests, "get", boom)
    with pytest.raises(Exception) as exc:
        svc.get_forecast(1, 2)
    assert "SECRETSECRET123" not in str(exc.value)
    assert exc.value.__cause__ is None


def test_redact_secrets():
    assert "abc" not in redact_secrets("GET /x?lat=1&appid=abc&units=metric")
    assert "units=metric" in redact_secrets("GET /x?lat=1&appid=abc&units=metric")


def test_redact_configured_key(monkeypatch):
    monkeypatch.setenv("OPENWEATHER_API_KEY", "configured-key-value")
    assert "configured-key-value" not in redact_secrets("oops configured-key-value oops")

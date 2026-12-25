"""Location-time handling and the 15-hour forecast. No external API calls."""
import importlib
import time
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

import pytest

from services.weather_service import WeatherService, local_datetime

TOKYO = 9 * 3600  # city.timezone for a city far from the server's zone


def ts(*args):
    return int(datetime(*args, tzinfo=timezone.utc).timestamp())


def item(t, temp=20, clouds=0):
    return {
        "dt": t,
        "main": {"temp": temp, "humidity": 50},
        "weather": [{"main": "Clear", "description": "clear sky", "icon": "01d"}],
        "wind": {"speed": 3}, "clouds": {"all": clouds}, "pop": 0.1,
    }


@pytest.fixture(params=["UTC", "America/Los_Angeles", "Pacific/Auckland"])
def server_tz(request, monkeypatch):
    """Run the same test with the server in very different time zones."""
    monkeypatch.setenv("TZ", request.param)
    time.tzset()
    yield request.param
    monkeypatch.undo()
    time.tzset()


def test_local_datetime_ignores_server_zone(server_tz):
    assert local_datetime(ts(2025, 6, 21, 3), TOKYO) == datetime(2025, 6, 21, 12)
    assert local_datetime(ts(2025, 6, 21, 3), -5 * 3600) == datetime(2025, 6, 20, 22)
    assert local_datetime(ts(2025, 6, 21, 3), None) == datetime(2025, 6, 21, 3)


def test_days_and_midday_follow_city_timezone(server_tz):
    svc = WeatherService("dummy")
    raw = {"city": {"timezone": TOKYO}, "list": [
        item(ts(2025, 6, 20, 18), temp=1),   # Jun 21 03:00 Tokyo
        item(ts(2025, 6, 21, 3), temp=25),   # Jun 21 12:00 Tokyo  <- midday
        item(ts(2025, 6, 21, 6), temp=26),   # Jun 21 15:00 Tokyo
        item(ts(2025, 6, 21, 15), temp=2),   # Jun 22 00:00 Tokyo
    ]}
    with patch.object(svc, "_get", return_value=raw):
        days = svc.get_forecast(35.0, 139.0)
    assert [d["date"] for d in days] == ["2025-06-21", "2025-06-22"]
    assert days[0]["factors"]["temperature"]["celsius"] == 25


def test_forecast_uv_month_uses_location_time(server_tz):
    svc = WeatherService("dummy")
    # 23:00 UTC on 30 Apr is already 08:00 on 1 May in Tokyo (northern summer factor)
    raw = {"city": {"timezone": TOKYO}, "list": [item(ts(2025, 4, 30, 23))]}
    with patch.object(svc, "_get", return_value=raw):
        uv = svc.get_forecast(35.0, 139.0)[0]["factors"]["uv_index"]
    sun = {"lon": 139.0, "timestamp": ts(2025, 4, 30, 23)}
    assert uv == svc._estimate_uv_index(0, 35.0, datetime(2025, 5, 1, 8), **sun) > 0
    assert uv != svc._estimate_uv_index(0, 35.0, datetime(2025, 4, 30, 23), **sun)


def test_missing_city_timezone_means_utc(server_tz):
    svc = WeatherService("dummy")
    with patch.object(svc, "_get", return_value={"list": [item(ts(2025, 6, 21, 13))]}):
        assert svc.get_forecast(10, 10)[0]["date"] == "2025-06-21"


def test_current_weather_uv_month_uses_location_time(server_tz):
    svc = WeatherService("dummy")
    raw = {
        "weather": [{"main": "Clear", "description": "clear sky", "icon": "01d"}],
        "main": {"temp": 20, "feels_like": 20, "humidity": 50, "pressure": 1000},
        "wind": {"speed": 3}, "clouds": {"all": 0}, "visibility": 10000,
        "sys": {"sunrise": ts(2025, 4, 30, 18), "sunset": ts(2025, 5, 1, 9)}, "dt": ts(2025, 4, 30, 23),
        "timezone": TOKYO, "name": "Tokyo",
    }
    with patch.object(svc, "_get", return_value=raw):
        w = svc.get_current_weather(35.0, 139.0)
    assert w["uv_index"] == svc._estimate_uv_index(
        0, 35.0, datetime(2025, 5, 1, 8), lon=139.0, timestamp=ts(2025, 4, 30, 23)) > 0


# --- 15-hour forecast ------------------------------------------------------
@pytest.fixture
def app_module(monkeypatch):
    for k in ("FLASK_DEBUG", "ALLOWED_ORIGINS"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setenv("OPENWEATHER_API_KEY", "dummy")
    import app as m
    return importlib.reload(m)


def test_hourly_uses_shared_estimators_and_local_time(app_module, server_tz):
    raw = {"city": {"timezone": TOKYO},
           "list": [item(ts(2025, 4, 30, 23), temp=22, clouds=40)]
           + [item(ts(2025, 5, 1, 2), temp=22, clouds=40)] * 4}
    resp = MagicMock()
    resp.json.return_value = raw
    resp.raise_for_status.return_value = None
    with patch.object(app_module.requests, "get", return_value=resp):
        r = app_module.app.test_client().get("/api/weather/hourly?lat=35&lon=139")
    assert r.status_code == 200
    first = r.get_json()["forecast"][0]
    svc = app_module.weather_service
    assert first["date"] == "2025-05-01T08:00:00"
    assert first["factors"]["uv_index"] == svc._estimate_uv_index(
        40, 35.0, datetime(2025, 5, 1, 8), lon=139, timestamp=ts(2025, 4, 30, 23)) > 0
    assert "pollen" not in first["factors"]
    assert first["estimated_fields"] == ["uv_index"]


def test_hourly_matches_daily_for_same_input(app_module):
    """Same sample through both paths gives the same UV."""
    sample = item(ts(2025, 6, 21, 3), temp=25, clouds=30)
    raw = {"city": {"timezone": TOKYO}, "list": [sample]}
    resp = MagicMock()
    resp.json.return_value = raw
    resp.raise_for_status.return_value = None
    svc = app_module.weather_service
    with patch.object(app_module.requests, "get", return_value=resp):
        hourly = app_module.app.test_client().get("/api/weather/hourly?lat=35&lon=139").get_json()["forecast"][0]
    with patch.object(svc, "_get", return_value=raw):
        daily = svc.get_forecast(35.0, 139.0)[0]
    assert hourly["factors"]["uv_index"] == daily["factors"]["uv_index"]

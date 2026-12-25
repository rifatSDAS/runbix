"""UV is 0 at night. No external API calls."""
from datetime import datetime, timezone
from unittest.mock import patch

from services.weather_service import WeatherService, sun_height_factor


def ts(*a):
    return int(datetime(*a, tzinfo=timezone.utc).timestamp())


def _item(t, pod):
    return {
        "dt": t, "sys": {"pod": pod},
        "main": {"temp": 20, "humidity": 50},
        "weather": [{"main": "Clear", "description": "clear sky", "icon": "01d"}],
        "wind": {"speed": 3}, "clouds": {"all": 0}, "pop": 0.1,
    }


def _current(dt):
    return {
        "weather": [{"main": "Clear", "description": "clear sky", "icon": "01d"}],
        "main": {"temp": 20, "feels_like": 20, "humidity": 50, "pressure": 1000},
        "wind": {"speed": 3}, "clouds": {"all": 0}, "visibility": 10000,
        "sys": {"sunrise": ts(2025, 6, 21, 5), "sunset": ts(2025, 6, 21, 20)},
        "dt": dt, "timezone": 0, "name": "X",
    }


def test_estimator_night_is_zero():
    svc = WeatherService("dummy")
    dt = datetime(2025, 6, 21, 12)
    assert svc._estimate_uv_index(0, 10, dt, is_night=True) == 0
    assert svc._estimate_uv_index(0, 10, dt) > 0


def test_uv_follows_sun_height():
    # Equator at the prime meridian near the equinox: solar noon is about 12:07 UTC
    f = [sun_height_factor(0, 0, ts(2025, 3, 20, h)) for h in (0, 7, 9, 12, 15, 17)]
    assert f[0] == 0
    assert f[1] < 0.1 < f[2] < 0.6
    assert f[3] > 0.99
    assert f[4] < 0.6 and f[5] < 0.1
    # Clock time must not matter: same solar time at 90 degrees east, 6 hours earlier
    assert abs(sun_height_factor(0, 90, ts(2025, 3, 20, 6)) - f[3]) < 0.01


def test_current_weather_night_and_day():
    svc = WeatherService("dummy")
    with patch.object(svc, "_get", return_value=_current(ts(2025, 6, 21, 23))):
        assert svc.get_current_weather(10, 10)["uv_index"] == 0
    with patch.object(svc, "_get", return_value=_current(ts(2025, 6, 21, 4))):
        assert svc.get_current_weather(10, 10)["uv_index"] == 0
    with patch.object(svc, "_get", return_value=_current(ts(2025, 6, 21, 12))):
        assert svc.get_current_weather(10, 10)["uv_index"] > 0


def test_forecast_uses_pod():
    svc = WeatherService("dummy")
    for pod, night in (("n", True), ("d", False)):
        raw = {"city": {"timezone": 0}, "list": [_item(ts(2025, 6, 21, 12), pod)]}
        with patch.object(svc, "_get", return_value=raw):
            uv = svc.get_forecast(10, 10)[0]["factors"]["uv_index"]
        assert (uv == 0) == night

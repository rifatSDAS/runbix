"""Current weather: precipitation now scores 100. No network."""
import copy
import os
from unittest.mock import patch

import pytest

from services.weather_service import WeatherService
from test_fixes import RAW_CURRENT

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))


def _raw(main):
    raw = copy.deepcopy(RAW_CURRENT)
    raw["weather"][0]["main"] = main
    return raw


def _current(main):
    svc = WeatherService("dummy")
    with patch.object(svc, "_get", return_value=_raw(main)):
        return svc, svc.get_current_weather(10.0, 10.0)


@pytest.mark.parametrize("main", ["Thunderstorm", "Drizzle", "Rain", "Snow"])
def test_precipitating_conditions_score_100(main):
    _, w = _current(main)
    assert w["precipitation"] == 100


@pytest.mark.parametrize("main", ["Clear", "Clouds", "Mist"])
def test_dry_conditions_score_0(main):
    _, w = _current(main)
    assert w["precipitation"] == 0


def test_pollen_uses_the_same_value():
    svc, rain = _current("Rain")
    _, dry = _current("Clear")
    assert rain["pollen"] == svc._estimate_pollen(_raw("Rain"), 100)
    assert rain["pollen"] < dry["pollen"]


def test_endpoint_rates_rain_with_100(monkeypatch):
    monkeypatch.chdir(ROOT)
    import app as m
    seen = {}
    real = m.analyze_conditions

    def spy(factors, std):
        seen.update(factors)
        return real(factors, std)

    with patch.object(m.weather_service, "_get", return_value=_raw("Rain")), \
         patch.object(m, "analyze_conditions", side_effect=spy):
        r = m.app.test_client().get("/api/weather/current?lat=10&lon=10")
    assert r.status_code == 200
    assert seen["precipitation"] == 100

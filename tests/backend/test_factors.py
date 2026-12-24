"""Threshold tests for every factor, using the real standard_data.json."""
import pytest

from utils.forecast import (
    analyze_temperature, analyze_precipitation, analyze_wind_speed,
    analyze_humidity, analyze_uv_index, analyze_pollen,
)

ZONES = ["Equatorial", "Mid-Latitude", "Polar"]


@pytest.mark.parametrize("zone", ZONES)
@pytest.mark.parametrize("fn,key", [
    (analyze_precipitation, "precipitation"),
    (analyze_wind_speed, "wind_speed"),
    (analyze_uv_index, "uv_index"),
    (analyze_pollen, "pollen"),
])
def test_upper_bound_factors(standard_data, zone, fn, key):
    d = standard_data[zone][key]
    assert fn(d["good"], standard_data[zone]) == "Good"
    assert fn(d["good"] + 0.01, standard_data[zone]) == "Moderate"
    assert fn(d["moderate"], standard_data[zone]) == "Moderate"
    assert fn(d["moderate"] + 0.01, standard_data[zone]) == "Bad"
    assert fn(0, standard_data[zone]) == "Good"


@pytest.mark.parametrize("zone", ZONES)
def test_temperature(standard_data, zone):
    std = standard_data[zone]
    t = std["temperature"]
    lo, hi = t["good"]
    assert analyze_temperature(lo, std) == "Good"
    assert analyze_temperature(hi, std) == "Good"
    assert analyze_temperature((lo + hi) / 2, std) == "Good"
    assert analyze_temperature(-50, std) == "Bad"
    assert analyze_temperature(60, std) == "Bad"
    m = t["moderate"]
    ranges = [(m[0], m[1])] + ([(m[2], m[3])] if len(m) >= 4 else [])
    for a, b in ranges:
        mid = (a + b) / 2
        if not (lo <= mid <= hi):
            assert analyze_temperature(mid, std) == "Moderate"


@pytest.mark.parametrize("zone", ZONES)
def test_humidity(standard_data, zone):
    std = standard_data[zone]
    h = std["humidity"]
    g0, g1 = h["good"]
    assert analyze_humidity(g0, std) == "Good"
    assert analyze_humidity(g1, std) == "Good"
    assert analyze_humidity(100.0, std) in ("Moderate", "Bad")
    m0, m1 = h["moderate"]
    mid = (m0 + m1) / 2
    if not (g0 <= mid <= g1):
        assert analyze_humidity(mid, std) == "Moderate"
    assert analyze_humidity(-1, std) == "Bad"
    assert analyze_humidity(101, std) == "Bad"

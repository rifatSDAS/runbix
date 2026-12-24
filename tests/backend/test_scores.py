import pytest

from utils.forecast import (
    analyze_conditions, calculate_overall_rating,
    calculate_overall_rating_weighted, get_rating_value,
)

GOOD = {
    "temperature": {"celsius": 15, "fahrenheit": 59},
    "precipitation": 0,
    "wind_speed": {"kmh": 5, "mph": 3},
    "humidity": 50,
    "uv_index": 1,
    "pollen": 1,
}
BAD = {
    "temperature": {"celsius": 60, "fahrenheit": 140},
    "precipitation": 100,
    "wind_speed": {"kmh": 90, "mph": 56},
    "humidity": 100,
    "uv_index": 11,
    "pollen": 900,
}


@pytest.fixture
def mid(standard_data):
    return standard_data["Mid-Latitude"]


def test_rating_values():
    assert get_rating_value("Good") == 2.0
    assert get_rating_value("Moderate") == 1.0
    assert get_rating_value("Bad") == 0.0


def test_all_good_scores_100(mid):
    r = analyze_conditions(GOOD, mid)
    assert r["running"] == {"rating": "Good", "confidence": 100}
    assert r["biking"] == {"rating": "Good", "confidence": 100}


def test_all_bad_scores_0(mid):
    r = analyze_conditions(BAD, mid)
    assert r["running"] == {"rating": "Bad", "confidence": 0}
    assert r["biking"] == {"rating": "Bad", "confidence": 0}


def test_running_is_unweighted_mean():
    assert calculate_overall_rating([2, 2, 2, 2, 1, 1])["confidence"] == 83
    assert calculate_overall_rating([2, 2, 1, 1, 1, 1])["confidence"] == 67
    assert calculate_overall_rating([0, 0, 0, 0, 0, 2])["confidence"] == 17


def test_label_cutoffs_weighted_exact():
    w = lambda *v: [(x, 1.0) for x in v]
    assert calculate_overall_rating_weighted(w(2, 2, 2, 2, 1))["rating"] == "Good"       # 90%
    assert calculate_overall_rating_weighted(w(2, 2, 2, 2, 0))["rating"] == "Moderate"   # 80%, capped by Bad
    assert calculate_overall_rating_weighted(w(2, 2, 1, 1, 1))["rating"] == "Moderate"   # 70%
    assert calculate_overall_rating_weighted(w(2, 2, 0, 0, 0))["rating"] == "Moderate"   # 40%
    assert calculate_overall_rating_weighted(w(2, 1, 0, 0, 0))["rating"] == "Bad"        # 30%


def test_bad_factor_caps_at_moderate_keeps_percentage():
    r = calculate_overall_rating_weighted([(2, 1.0)] * 9 + [(0, 1.0)])
    assert r["rating"] == "Moderate" and r["confidence"] == 90
    r = calculate_overall_rating([2, 2, 2, 2, 2, 0])
    assert r["rating"] == "Moderate" and r["confidence"] == 83


def test_label_cutoffs_running():
    assert calculate_overall_rating([2, 2, 2, 2, 2, 2])["rating"] == "Good"
    assert calculate_overall_rating([2, 2, 2, 1, 1, 0])["rating"] == "Moderate"  # 67%
    assert calculate_overall_rating([2, 2, 0, 0, 0, 0])["rating"] == "Bad"       # 33%


def test_biking_weights_precip_and_wind(mid):
    """Bad precipitation hurts biking more than bad humidity (weight 1.5 vs 1.0)."""
    wet = {**GOOD, "precipitation": 100}
    humid = {**GOOD, "humidity": 100}
    assert analyze_conditions(wet, mid)["biking"]["confidence"] == 79    # 11/14
    assert analyze_conditions(humid, mid)["biking"]["confidence"] == 86  # 12/14
    windy = {**GOOD, "wind_speed": {"kmh": 90, "mph": 56}}
    assert analyze_conditions(windy, mid)["biking"]["confidence"] == 79
    # Running treats every factor equally
    assert analyze_conditions(wet, mid)["running"]["confidence"] == 83
    assert analyze_conditions(humid, mid)["running"]["confidence"] == 83


@pytest.mark.parametrize("factors", [GOOD, BAD, {**GOOD, "pollen": 75}, {**BAD, "humidity": 50}])
def test_scores_within_0_100(mid, factors):
    r = analyze_conditions(factors, mid)
    for activity in ("running", "biking"):
        assert 0 <= r[activity]["confidence"] <= 100


def test_weighted_clamps_out_of_range_values():
    assert calculate_overall_rating_weighted([(5.0, 1.0)])["confidence"] == 100
    assert calculate_overall_rating_weighted([(-3.0, 1.0)])["confidence"] == 0
    assert calculate_overall_rating_weighted([])["confidence"] == 50


def _no_pollen(temp, precip, wind, humidity, uv):
    return {
        "temperature": {"celsius": temp, "fahrenheit": temp * 9 / 5 + 32},
        "precipitation": precip,
        "wind_speed": {"kmh": wind, "mph": wind * 0.621371},
        "humidity": humidity,
        "uv_index": uv,
    }


def test_pollen_absent_is_not_scored(mid):
    r = analyze_conditions(_no_pollen(15, 0, 5, 50, 1), mid)
    assert "pollen" not in r["factor_ratings"]


def test_measured_pollen_still_counts(mid):
    r = analyze_conditions({**_no_pollen(15, 0, 5, 50, 1), "pollen": 900}, mid)
    assert "pollen" in r["factor_ratings"]


def test_mid_latitude_wet_cold_without_pollen(mid):
    r = analyze_conditions(_no_pollen(6, 100, 18, 86, 0), mid)
    assert (r["running"]["rating"], r["running"]["confidence"]) == ("Moderate", 40)
    assert (r["biking"]["rating"], r["biking"]["confidence"]) == ("Bad", 38)


def test_mid_latitude_dry_cool_without_pollen(mid):
    r = analyze_conditions(_no_pollen(7.3, 0, 9.9, 87, 0), mid)
    assert (r["running"]["rating"], r["running"]["confidence"]) == ("Moderate", 70)
    assert (r["biking"]["rating"], r["biking"]["confidence"]) == ("Moderate", 75)

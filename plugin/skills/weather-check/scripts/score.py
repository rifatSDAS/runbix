#!/usr/bin/env python3
"""Score weather for running and biking with the RunBiX rules.

Reads JSON on stdin and writes JSON. Makes no network calls. forecast.py,
geo_utils.py and standard_data.json are copies of the web app's files.
"""
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import forecast as rules  # noqa: E402
from geo_utils import identify_region  # noqa: E402

DATA = Path(__file__).resolve().parent / "standard_data.json"
BIKING_WEIGHTS = {"precipitation": 1.5, "wind_speed": 1.5}
# factor: {input key: conversion to the unit the rules use}
INPUTS = {
    "temperature": {"temp_c": lambda v: v, "temp_f": lambda v: (v - 32) * 5 / 9},
    "precipitation": {"precip_pct": lambda v: v},
    "wind_speed": {
        "wind_kmh": lambda v: v,
        "wind_mph": lambda v: v * 1.609344,
        "wind_ms": lambda v: v * 3.6,
    },
    "humidity": {"humidity": lambda v: v},
    "uv_index": {"uv": lambda v: v},
    "pollen": {"pollen": lambda v: v},
}
LIMITS = {
    "temperature": (-90, 60),
    "precipitation": (0, 100),
    "wind_speed": (0, 450),
    "humidity": (0, 100),
    "uv_index": (0, 25),
    "pollen": (0, 100000),
}
REQUIRED = ("temperature", "precipitation", "wind_speed")
ANALYZE = {
    "temperature": rules.analyze_temperature,
    "precipitation": rules.analyze_precipitation,
    "wind_speed": rules.analyze_wind_speed,
    "humidity": rules.analyze_humidity,
    "uv_index": rules.analyze_uv_index,
    "pollen": rules.analyze_pollen,
}


def number(value, name, low, high):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{name} must be a number")
    if not math.isfinite(value) or not low <= value <= high:
        raise ValueError(f"{name} must be between {low} and {high}")
    return value


def read_factors(period):
    known = {key for options in INPUTS.values() for key in options} | {"label"}
    unknown = sorted(set(period) - known)
    if unknown:
        raise ValueError(f"unknown keys: {', '.join(unknown)}")
    values = {}
    for factor, options in INPUTS.items():
        given = [key for key in options if period.get(key) is not None]
        if len(given) > 1:
            raise ValueError(f"give only one of: {', '.join(given)}")
        if given:
            raw = number(period[given[0]], given[0], -math.inf, math.inf)
            values[factor] = number(options[given[0]](raw), factor, *LIMITS[factor])
        elif factor in REQUIRED:
            raise ValueError(f"missing required value: {' or '.join(options)}")
    return values


def score_period(period, standard):
    values = read_factors(period)
    ratings = {name: ANALYZE[name](value, standard) for name, value in values.items()}
    points = {name: rules.get_rating_value(r) for name, r in ratings.items()}
    return {
        "label": period.get("label", ""),
        "running": rules.calculate_overall_rating(list(points.values())),
        "biking": rules.calculate_overall_rating_weighted(
            [(p, BIKING_WEIGHTS.get(name, 1.0)) for name, p in points.items()]
        ),
        "factor_ratings": ratings,
        "limiting_factors": [name for name, r in ratings.items() if r == "Bad"],
        "missing": [name for name in INPUTS if name not in values],
    }


def score(request):
    if not isinstance(request, dict) or not isinstance(request.get("periods"), list):
        raise ValueError('expected {"lat": number, "periods": [...]}')
    if not request["periods"]:
        raise ValueError("periods is empty")
    lat = number(request.get("lat"), "lat", -90, 90)
    region = identify_region(lat)
    standard = json.loads(DATA.read_text(encoding="utf-8"))[region["name"]]
    results = []
    for index, period in enumerate(request["periods"], 1):
        if not isinstance(period, dict):
            raise ValueError(f"period {index} must be an object")
        try:
            results.append(score_period(period, standard))
        except ValueError as error:
            raise ValueError(f"period {index}: {error}") from None
    return {"region": region["name"], "periods": results}


def main():
    try:
        result = score(json.load(sys.stdin))
    except ValueError as error:  # includes invalid JSON
        print(f"error: {error}", file=sys.stderr)
        return 1
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())

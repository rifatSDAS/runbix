"""ORS response formatting. No external API calls."""
import json
from pathlib import Path

from services.routing_service import RoutingService

CFG = json.loads((Path(__file__).resolve().parents[2] / "data" / "routing_config.json").read_text())


def _data():
    seg = lambda a, d, n: {"ascent": a, "descent": d, "steps": [
        {"instruction": f"s{n}{i}", "distance": 10, "duration": 1} for i in range(2)]}
    return {"features": [{
        "geometry": {"type": "LineString", "coordinates": []},
        "properties": {"summary": {"distance": 10000, "duration": 99999},
                       "segments": [seg(10, 4, "a"), seg(25, 7, "b")]},
    }]}


def test_running_duration_uses_config_speed():
    svc = RoutingService()
    for key in ("road_running", "trail_running"):
        r = svc._format_ors_response(_data(), CFG["profiles"][key])
        assert r["duration_minutes"] == 10 / CFG["profiles"][key]["speed_kmh"] * 60


def test_biking_keeps_ors_duration():
    r = RoutingService()._format_ors_response(_data(), CFG["profiles"]["road_biking"])
    assert r["duration_minutes"] == 99999 / 60


def test_multi_segment_totals_and_steps():
    r = RoutingService()._format_ors_response(_data(), CFG["profiles"]["road_running"])
    assert r["elevation_gain_m"] == 35 and r["elevation_loss_m"] == 11
    assert [i["text"] for i in r["instructions"]] == ["sa0", "sa1", "sb0", "sb1"]

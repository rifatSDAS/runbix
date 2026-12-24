"""AI route planning: start point, loop vs destination, real errors. No network."""
import os
import sys
from unittest.mock import patch

import pytest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
A = (40.0, -74.0)
B = (41.5, -73.2)


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.chdir(ROOT)  # app.py loads data/standard_data.json relatively
    import app as app_module
    app_module.app.config["TESTING"] = True
    return app_module, app_module.app.test_client()


def _parsed(start, end=None, round_trip=True, distance=10, destination=None, **extra):
    return {"activity_type": "road_running", "distance_km": distance,
            "start_point": list(start), "end_point": list(end) if end else None,
            "round_trip": round_trip, "destination": destination,
            "preferences": {}, "weather_considerations": {}, **extra}


def _post(client, app_module, parsed, route):
    calls = []

    def fake_plan(**kw):
        calls.append(kw)
        return route

    with patch.object(app_module.ai_service, "parse_route_request", return_value=parsed), \
         patch.object(app_module.ai_service, "generate_response", return_value="ok"), \
         patch.object(app_module.routing_service, "plan_route", side_effect=fake_plan):
        resp = client.post("/api/routing/ai-plan", json={
            "message": "Plan a 10km road run",
            "location": {"lat": parsed["start_point"][0] if parsed["start_point"] else None,
                         "lon": parsed["start_point"][1] if parsed["start_point"] else None}})
    return resp.get_json(), calls


GOOD = {"geometry": {"type": "LineString", "coordinates": []}, "distance_km": 10.0}


def test_loop_starts_and_ends_at_start_after_manual_a_to_b(client):
    module, c = client
    # Manual route A -> B existed; the frontend now sends the Start field (A).
    body, calls = _post(c, module, _parsed(A), GOOD)
    assert body["suggested_route"] == GOOD
    assert calls[0]["start"] == A and calls[0]["end"] == A
    assert B not in [calls[0]["start"], calls[0]["end"]]
    assert len(calls[0]["waypoints"]) == 3  # a loop, not a straight line


def test_named_destination_is_the_end(client):
    module, c = client
    body, calls = _post(c, module, _parsed(A, end=B, round_trip=False, destination="old town"), GOOD)
    assert calls[0]["start"] == A and calls[0]["end"] == B
    assert calls[0]["waypoints"] == []


def test_routing_error_is_returned_not_swallowed(client):
    module, c = client
    body, _ = _post(c, module, _parsed(A), {"error": "ORS quota exceeded"})
    assert body["suggested_route"] == {"error": "ORS quota exceeded"}


def test_routing_exception_is_returned(client):
    module, c = client
    with patch.object(module.ai_service, "parse_route_request", return_value=_parsed(A)), \
         patch.object(module.ai_service, "generate_response", return_value="ok"), \
         patch.object(module.routing_service, "plan_route", side_effect=RuntimeError("boom")):
        body = c.post("/api/routing/ai-plan", json={"message": "x"}).get_json()
    assert "boom" in body["suggested_route"]["error"]


def test_no_start_asks_user_to_pick(client):
    module, c = client
    body, calls = _post(c, module, _parsed(A) | {"start_point": None}, GOOD)
    assert not calls
    assert "start point" in body["suggested_route"]["error"].lower()


def test_unknown_destination_is_an_error(client):
    module, c = client
    parsed = _parsed(A, round_trip=False, destination="nowhere",
                     destination_error="Could not find the destination 'nowhere'.")
    body, calls = _post(c, module, parsed, GOOD)
    assert not calls
    assert "nowhere" in body["suggested_route"]["error"]

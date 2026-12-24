"""Tests for the Claude plugin. No external API calls."""
import importlib.util
import io
import json
import os
import random
import subprocess
import sys
import urllib.error
import xml.etree.ElementTree as ET
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = ROOT / "plugin/skills/weather-check/scripts"
WAYPOINTS = ROOT / "plugin/skills/plan-route/scripts/waypoints_gpx.py"
SERVER = ROOT / "plugin-routes/server/route_server.py"
NS = {"g": "http://www.topografix.com/GPX/1/1"}


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def run(script, *args, stdin="", env=None):
    return subprocess.run([sys.executable, str(script), *args], input=stdin, env=env,
                          capture_output=True, text=True, timeout=30)


def score(lat, **period):
    done = run(SCRIPTS / "score.py", stdin=json.dumps({"lat": lat, "periods": [period]}))
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)["periods"][0]


@pytest.mark.parametrize("app_file, copy", [
    ("backend/utils/forecast.py", "forecast.py"),
    ("backend/utils/geo_utils.py", "geo_utils.py"),
    ("data/standard_data.json", "standard_data.json"),
])
def test_plugin_copy_matches_app(app_file, copy):
    # read_text() ignores CRLF/LF differences
    assert (SCRIPTS / copy).read_text() == (ROOT / app_file).read_text()


def test_main_plugin_starts_no_programs():
    manifest = json.loads((ROOT / "plugin/.claude-plugin/plugin.json").read_text())
    assert not {"mcpServers", "hooks", "userConfig"} & set(manifest)
    assert not (ROOT / "plugin/.mcp.json").exists()


def test_full_input_gives_the_app_score():
    rules = load("plugin_forecast", SCRIPTS / "forecast.py")
    standards = json.loads((SCRIPTS / "standard_data.json").read_text())
    rng = random.Random(1)
    periods, expected = [], []
    for _ in range(300):
        t, p, w = rng.uniform(-30, 45), rng.randint(0, 100), rng.uniform(0, 60)
        h, u, n = rng.randint(0, 100), rng.uniform(0, 12), rng.randint(0, 300)
        periods.append(dict(temp_c=t, precip_pct=p, wind_kmh=w, humidity=h, uv=u, pollen=n))
        expected.append(dict(temperature={"celsius": t}, precipitation=p,
                             wind_speed={"kmh": w}, humidity=h, uv_index=u, pollen=n))
    for lat, zone in ((0, "Equatorial"), (-40, "Mid-Latitude"), (70, "Polar")):
        done = run(SCRIPTS / "score.py", stdin=json.dumps({"lat": lat, "periods": periods}))
        for got, factors in zip(json.loads(done.stdout)["periods"], expected, strict=True):
            want = rules.analyze_conditions(factors, standards[zone])
            assert {k: got[k] for k in want} == want


def test_missing_factors_are_left_out_and_named():
    got = score(48, temp_c=15, precip_pct=0, wind_kmh=5)
    assert got["running"] == {"rating": "Good", "confidence": 100}
    assert got["missing"] == ["humidity", "uv_index", "pollen"]


@pytest.mark.parametrize("factor, value", [
    ("temp_c", -20), ("precip_pct", 100), ("wind_kmh", 90),
    ("humidity", 95), ("uv", 11), ("pollen", 500),
])
def test_any_bad_factor_prevents_good(factor, value):
    good = dict(temp_c=15, precip_pct=0, wind_kmh=5, humidity=50, uv=1, pollen=0)
    assert score(48, **good)["running"] == {"rating": "Good", "confidence": 100}
    got = score(48, **{**good, factor: value})
    assert len(got["limiting_factors"]) == 1
    assert got["running"] == {"rating": "Moderate", "confidence": 83}
    assert got["biking"]["rating"] == "Moderate"


def test_moderate_factor_can_still_be_good():
    got = score(48, temp_c=25, precip_pct=0, wind_kmh=5, humidity=50, uv=1, pollen=0)
    assert got["running"] == {"rating": "Good", "confidence": 92}


def test_units_agree():
    a = score(48, temp_c=23, precip_pct=0, wind_kmh=18)
    assert a == score(48, temp_f=73.4, precip_pct=0, wind_mph=11.185)
    assert a == score(48, temp_c=23, precip_pct=0, wind_ms=5)


@pytest.mark.parametrize("period", [
    {"precip_pct": 0, "wind_kmh": 5},
    {"temp_c": 10, "precip_pct": 120, "wind_kmh": 5},
    {"temp_c": 10, "temp_f": 50, "precip_pct": 0, "wind_kmh": 5},
    {"temp_c": 10, "precip_mm": 3, "wind_kmh": 5},
    {"temp_c": "10", "precip_pct": 0, "wind_kmh": 5},
])
def test_bad_input_is_refused(period):
    done = run(SCRIPTS / "score.py", stdin=json.dumps({"lat": 48, "periods": [period]}))
    assert done.returncode == 1 and done.stderr.startswith("error:")


def test_waypoint_file_is_labelled_and_never_overwrites(tmp_path):
    out = tmp_path / "a.gpx"
    args = ("--name", "A & <B>", "--out", str(out),
            "--point=-33.9,151.2,Start", "--point=-33.8,151.3")
    done = run(WAYPOINTS, *args)
    assert done.returncode == 0, done.stderr
    root = ET.parse(out).getroot()
    assert "NOT A ROAD ROUTE" in root.find("g:metadata/g:desc", NS).text
    assert len(root.findall("g:rte/g:rtept", NS)) == 2 and not root.findall("g:trk", NS)
    assert run(WAYPOINTS, *args).returncode == 1


@pytest.fixture
def server(monkeypatch, tmp_path):
    monkeypatch.setenv("CLAUDE_PROJECT_DIR", str(tmp_path))
    monkeypatch.setenv("RUNBIX_ORS_KEY", "secret-key")
    return load("route_server", SERVER)


REPLY = {"features": [{
    "geometry": {"coordinates": [[11.5, 48.1, 500.0], [11.6, 48.2, 510.5]]},
    "properties": {"summary": {"distance": 9876.0}, "ascent": 10.5, "descent": 0},
}]}
LOOP = {"activity": "road_running", "points": [[48.1, 11.5]], "loop_km": 10,
        "name": "Loop", "filename": "loop.gpx"}


def test_loop_request_and_gpx(server, monkeypatch, tmp_path):
    sent = {}

    class Opener:
        def open(self, request, timeout):
            sent.update(url=request.full_url, body=json.loads(request.data),
                        auth=request.get_header("Authorization"))
            return io.BytesIO(json.dumps(REPLY).encode())

    monkeypatch.setattr(server.urllib.request, "build_opener", lambda *a: Opener())
    result = server.plan_route(LOOP)
    assert sent["url"] == ("https://api.heigit.org/openrouteservice/v2/directions/"
                           "foot-walking/geojson")
    assert sent["auth"] == "secret-key"
    assert sent["body"]["coordinates"] == [[11.5, 48.1]]
    assert sent["body"]["options"]["round_trip"]["length"] == 10000
    assert result["distance_km"] == 9.88 and result["climb_m"] == 10.5
    points = ET.parse(tmp_path / "loop.gpx").getroot().findall("g:trk/g:trkseg/g:trkpt", NS)
    assert points[1].attrib == {"lat": "48.200000", "lon": "11.600000"}
    assert points[1].find("g:ele", NS).text == "510.5"


@pytest.mark.parametrize("change", [
    {"filename": "../x.gpx"}, {"filename": "/tmp/x.gpx"}, {"filename": "x.sh"},
    {"points": [[148.1, 11.5]]}, {"loop_km": 500}, {"loop_km": None},
    {"activity": "driving"}, {"points": [[1, 1], [2, 2]]},
])
def test_bad_route_input_is_refused(server, change):
    with pytest.raises(server.RouteError):
        server.plan_route({**LOOP, **change})


def test_key_never_appears_in_errors(server, monkeypatch):
    class Opener:
        def open(self, request, timeout):
            raise urllib.error.HTTPError(request.full_url, 403, "secret-key", {}, None)

    monkeypatch.setattr(server.urllib.request, "build_opener", lambda *a: Opener())
    with pytest.raises(server.RouteError) as caught:
        server.plan_route(LOOP)
    assert "secret-key" not in str(caught.value)


def test_mcp_conversation_without_key(tmp_path):
    messages = [
        {"jsonrpc": "2.0", "id": 1, "method": "initialize",
         "params": {"protocolVersion": "2025-06-18"}},
        {"jsonrpc": "2.0", "method": "notifications/initialized"},
        {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
        {"jsonrpc": "2.0", "id": 3, "method": "tools/call",
         "params": {"name": "plan_route", "arguments": LOOP}},
        {"jsonrpc": "2.0", "id": 4, "method": "nope"},
    ]
    env = {**os.environ, "RUNBIX_ORS_KEY": "", "CLAUDE_PROJECT_DIR": str(tmp_path)}
    done = run(SERVER, stdin="".join(json.dumps(m) + "\n" for m in messages), env=env)
    replies = [json.loads(line) for line in done.stdout.splitlines()]
    assert [r["id"] for r in replies] == [1, 2, 3, 4]
    assert replies[1]["result"]["tools"][0]["name"] == "plan_route"
    assert replies[2]["result"]["isError"] and "No OpenRouteService key" in str(replies[2])
    assert replies[3]["error"]["code"] == -32601
    assert not list(tmp_path.iterdir())

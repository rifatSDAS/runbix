"""Tests for the Claude plugin. No external API calls."""
import importlib.util
import io
import json
import os
import subprocess
import sys
import urllib.error
import xml.etree.ElementTree as ET
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SKILLS = ROOT / "plugin/skills"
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


def test_main_plugin_holds_no_programs():
    manifest = json.loads((ROOT / "plugin/.claude-plugin/plugin.json").read_text())
    assert not {"mcpServers", "hooks", "userConfig"} & set(manifest)
    files = [p for p in (ROOT / "plugin").rglob("*")
             if p.is_file() and "__pycache__" not in p.parts]
    assert {p.suffix for p in files} <= {".md", ".json", ".png", ""}
    assert not any(p.read_bytes().startswith(b"#!") for p in files)


def test_skill_limits_match_the_app():
    text = (SKILLS / "weather-check/SKILL.md").read_text(encoding="utf-8")
    zones = json.loads((ROOT / "data/standard_data.json").read_text())

    def spans(v):
        return ", or ".join(f"{v[i]} to {v[i + 1]}" for i in range(0, len(v), 2))

    expected = []
    for zone, data in zones.items():
        for key, label in (("temperature", "Temperature °C"), ("precipitation", "Precipitation %"),
                           ("wind_speed", "Wind km/h"), ("humidity", "Humidity %"),
                           ("uv_index", "UV index"), ("pollen", "Pollen count")):
            good, moderate = data[key]["good"], data[key]["moderate"]
            cells = ([spans(good), spans(moderate)] if isinstance(good, list)
                     else [f"up to {good}", f"up to {moderate}"])
            expected.append(f"| {zone} | {label} | {cells[0]} | {cells[1]} |")
    rows = [line for line in text.splitlines()
            if line.startswith(tuple(f"| {zone} |" for zone in zones))]
    assert rows == expected


def test_skill_zones_and_example_match_the_app():
    text = (SKILLS / "weather-check/SKILL.md").read_text(encoding="utf-8")
    geo = load("app_geo_utils", ROOT / "backend/utils/geo_utils.py")
    rules = load("app_forecast", ROOT / "backend/utils/forecast.py")
    assert f"Up to {geo.EQUATORIAL_MAX_LAT} is Equatorial" in text
    assert f"up to {geo.MID_LATITUDE_MAX_LAT} is Mid-Latitude" in text
    standard = json.loads((ROOT / "data/standard_data.json").read_text())["Mid-Latitude"]
    got = rules.analyze_conditions({
        "temperature": {"celsius": 6}, "precipitation": 100, "wind_speed": {"kmh": 18},
        "humidity": 86, "uv_index": 0}, standard)
    assert got["running"] == {"rating": "Moderate", "confidence": 40}
    assert got["biking"] == {"rating": "Bad", "confidence": 38}
    assert "= 40%, Moderate" in text and "shown as 38%, Bad" in text


def test_waypoint_template_is_valid_gpx():
    text = (SKILLS / "plan-route/SKILL.md").read_text(encoding="utf-8")
    root = ET.fromstring(text.split("```xml\n")[1].split("```")[0].encode())
    assert "NOT A ROAD ROUTE" in root.find("g:metadata/g:desc", NS).text
    assert len(root.findall("g:rte/g:rtept", NS)) == 2 and not root.findall("g:trk", NS)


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

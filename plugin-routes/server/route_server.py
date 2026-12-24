#!/usr/bin/env python3
"""RunBiX local MCP server: road-following GPX routes from OpenRouteService.

Uses only the Python standard library. Sends the route points and the user's
key to api.heigit.org, and nothing anywhere else.
"""
import json
import math
import os
import sys
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ORS_URL = "https://api.heigit.org/openrouteservice/v2/directions/{profile}/geojson"
CREDIT = "openrouteservice.org by HeiGIT | Map data: OpenStreetMap contributors"
PROFILES = {
    "road_running": "foot-walking",
    "trail_running": "foot-hiking",
    "road_biking": "cycling-road",
    "mountain_biking": "cycling-mountain",
    "gravel_biking": "cycling-regular",
}
TOOL = {
    "name": "plan_route",
    "description": (
        "Plan a running or biking route that follows mapped roads and trails, and "
        "save it as a GPX file in the project folder. Give one point plus loop_km "
        "for a loop, or two or more points for a route through them in order."
    ),
    "inputSchema": {
        "type": "object",
        "properties": {
            "activity": {"type": "string", "enum": list(PROFILES)},
            "points": {
                "type": "array", "minItems": 1, "maxItems": 25,
                "description": "[latitude, longitude] pairs in order",
                "items": {"type": "array", "items": {"type": "number"},
                          "minItems": 2, "maxItems": 2},
            },
            "loop_km": {"type": "number", "minimum": 1, "maximum": 100},
            "seed": {"type": "integer", "minimum": 0,
                     "description": "Change it to get a different loop"},
            "name": {"type": "string"},
            "filename": {"type": "string", "description": "For example morning-loop.gpx"},
        },
        "required": ["activity", "points", "name", "filename"],
        "additionalProperties": False,
    },
}


class RouteError(Exception):
    """A message that is safe to show to the user."""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """Never forward the API key to another address."""

    def redirect_request(self, *args, **kwargs):
        return None


def is_number(value):
    return (isinstance(value, (int, float)) and not isinstance(value, bool)
            and math.isfinite(value))


def build_request(args):
    if args.get("activity") not in PROFILES:
        raise RouteError(f"activity must be one of: {', '.join(PROFILES)}")
    points = args.get("points")
    if not isinstance(points, list) or not 1 <= len(points) <= 25:
        raise RouteError("points must hold 1 to 25 [latitude, longitude] pairs")
    coordinates = []
    for point in points:
        if (not isinstance(point, list) or len(point) != 2
                or not all(is_number(v) for v in point)
                or abs(point[0]) > 90 or abs(point[1]) > 180):
            raise RouteError(f"not a valid [latitude, longitude] pair: {point}")
        coordinates.append([point[1], point[0]])  # ORS expects lon, lat
    body = {"coordinates": coordinates, "elevation": True, "instructions": False}
    options = {}
    if args["activity"] == "road_running":
        options["avoid_features"] = ["steps"]
    loop_km = args.get("loop_km")
    if loop_km is not None:
        if len(points) != 1:
            raise RouteError("a loop takes exactly one point")
        if not is_number(loop_km) or not 1 <= loop_km <= 100:
            raise RouteError("loop_km must be between 1 and 100")
        seed = args.get("seed", 1)
        if isinstance(seed, bool) or not isinstance(seed, int) or seed < 0:
            raise RouteError("seed must be a whole number, 0 or higher")
        options["round_trip"] = {"length": round(loop_km * 1000), "points": 4, "seed": seed}
    elif len(points) < 2:
        raise RouteError("give loop_km for a loop, or at least two points")
    if options:
        body["options"] = options
    return PROFILES[args["activity"]], body


def output_path(filename):
    if (not isinstance(filename, str) or not filename.lower().endswith(".gpx")
            or Path(filename).name != filename or "\\" in filename
            or filename.startswith(".")):
        raise RouteError("filename must be a plain name ending in .gpx, with no folder")
    path = Path(os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()) / filename
    if path.exists():
        raise RouteError(f"{filename} already exists; choose another name")
    return path


def fetch(profile, body, key):
    request = urllib.request.Request(
        ORS_URL.format(profile=profile),
        data=json.dumps(body).encode(),
        headers={"Authorization": key, "Content-Type": "application/json",
                 "Accept": "application/geo+json", "User-Agent": "RunBiX-plugin/0.1"},
    )
    try:
        with urllib.request.build_opener(NoRedirect).open(request, timeout=30) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        if error.code in (401, 403):
            raise RouteError("OpenRouteService refused the key, or its quota is used up") from None
        if error.code == 429:
            raise RouteError("OpenRouteService rate limit reached; try again later") from None
        if error.code in (400, 404):
            raise RouteError("OpenRouteService found no route for these points") from None
        raise RouteError(f"OpenRouteService returned HTTP {error.code}") from None
    except (OSError, ValueError):
        raise RouteError("could not reach OpenRouteService or read its reply") from None


def build_gpx(name, activity, coordinates):
    gpx = ET.Element("gpx", {"version": "1.1", "creator": "RunBiX",
                             "xmlns": "http://www.topografix.com/GPX/1/1"})
    meta = ET.SubElement(gpx, "metadata")
    ET.SubElement(meta, "name").text = name
    ET.SubElement(meta, "desc").text = f"Route data: {CREDIT}"
    track = ET.SubElement(gpx, "trk")
    ET.SubElement(track, "name").text = name
    ET.SubElement(track, "type").text = activity
    segment = ET.SubElement(track, "trkseg")
    for coordinate in coordinates:
        point = ET.SubElement(segment, "trkpt", {
            "lat": f"{coordinate[1]:.6f}", "lon": f"{coordinate[0]:.6f}"})
        if len(coordinate) > 2:
            ET.SubElement(point, "ele").text = f"{coordinate[2]:.1f}"
    ET.indent(gpx)
    return ET.tostring(gpx, encoding="utf-8", xml_declaration=True)


def plan_route(args):
    if not isinstance(args.get("name"), str) or not args["name"].strip():
        raise RouteError("name is required")
    profile, body = build_request(args)
    path = output_path(args.get("filename"))
    key = os.environ.get("RUNBIX_ORS_KEY", "").strip()
    if not key or key.startswith("${"):
        raise RouteError(
            "No OpenRouteService key is set. Add your free key in the RunBiX plugin "
            "settings in Claude Code. Do not paste it into the chat.")
    data = fetch(profile, body, key)
    try:
        feature = data["features"][0]
        coordinates = feature["geometry"]["coordinates"]
        properties = feature["properties"]
        result = {
            "file": str(path),
            "distance_km": round(properties["summary"]["distance"] / 1000, 2),
            "climb_m": properties.get("ascent"),
            "descent_m": properties.get("descent"),
            "track_points": len(coordinates),
            "credit": CREDIT,
        }
        if len(coordinates) < 2:
            raise ValueError
        content = build_gpx(args["name"].strip(), args["activity"], coordinates)
    except (KeyError, IndexError, TypeError, ValueError):
        raise RouteError("OpenRouteService sent an unexpected reply") from None
    if args.get("loop_km") is not None:
        result["requested_km"] = args["loop_km"]
    try:
        with open(path, "xb") as file:
            file.write(content)
    except OSError as error:
        raise RouteError(f"could not write the file: {error.strerror}") from None
    return result


def handle(message):
    """Return the result for a request. Raises LookupError for unknown methods."""
    method, params = message.get("method"), message.get("params") or {}
    if method == "initialize":
        return {"protocolVersion": params.get("protocolVersion", "2025-06-18"),
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "runbix-routes", "version": "0.1.0"}}
    if method == "ping":
        return {}
    if method == "tools/list":
        return {"tools": [TOOL]}
    if method == "tools/call" and params.get("name") == TOOL["name"]:
        try:
            text, failed = json.dumps(plan_route(params.get("arguments") or {})), False
        except RouteError as error:
            text, failed = str(error), True
        return {"content": [{"type": "text", "text": text}], "isError": failed}
    raise LookupError(method)


def main():
    for line in sys.stdin:
        if not line.strip():
            continue
        reply = {"jsonrpc": "2.0", "id": None}
        try:
            message = json.loads(line)
            if "id" not in message:
                continue  # notification
            reply["id"] = message["id"]
            reply["result"] = handle(message)
        except LookupError:
            reply["error"] = {"code": -32601, "message": "Method or tool not found"}
        except (ValueError, TypeError, AttributeError):
            reply["error"] = {"code": -32600, "message": "Invalid request"}
        print(json.dumps(reply), flush=True)


if __name__ == "__main__":
    main()

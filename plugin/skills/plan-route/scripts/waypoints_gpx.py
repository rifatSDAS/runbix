#!/usr/bin/env python3
"""Write a GPX file of waypoints only. It is not a road-following route."""
import argparse
import sys
import xml.etree.ElementTree as ET

NOTE = (
    "NOT A ROAD ROUTE. Waypoints only: your device or app must calculate the "
    "way between them."
)


def parse_point(text):
    parts = text.split(",", 2)
    try:
        lat, lon = float(parts[0]), float(parts[1])
    except (IndexError, ValueError):
        raise argparse.ArgumentTypeError(f"expected lat,lon,name: {text!r}") from None
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        raise argparse.ArgumentTypeError(f"coordinates out of range: {text!r}")
    return lat, lon, parts[2].strip() if len(parts) > 2 else ""


def build(name, points):
    gpx = ET.Element("gpx", {
        "version": "1.1", "creator": "RunBiX",
        "xmlns": "http://www.topografix.com/GPX/1/1",
    })
    meta = ET.SubElement(gpx, "metadata")
    ET.SubElement(meta, "name").text = name
    ET.SubElement(meta, "desc").text = NOTE
    route = ET.SubElement(gpx, "rte")
    ET.SubElement(route, "name").text = f"{name} (waypoints only)"
    ET.SubElement(route, "desc").text = NOTE
    for index, (lat, lon, label) in enumerate(points, 1):
        point = ET.SubElement(route, "rtept", {"lat": f"{lat:.6f}", "lon": f"{lon:.6f}"})
        ET.SubElement(point, "name").text = label or f"Point {index}"
    ET.indent(gpx)
    return ET.tostring(gpx, encoding="utf-8", xml_declaration=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--name", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--point", action="append", type=parse_point, required=True,
                        help='"lat,lon,name"; repeat in order')
    args = parser.parse_args()
    if len(args.point) < 2:
        parser.error("give at least two points")
    try:
        with open(args.out, "xb") as file:
            file.write(build(args.name, args.point))
    except OSError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    print(f"Wrote {args.out}: {len(args.point)} waypoints. {NOTE}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

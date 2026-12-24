---
name: plan-route
description: Creates GPX files for running and biking that import into GPS watches, bike computers and route apps. Use when the user wants a running or cycling route, a loop of a given distance, or a GPX file to download or import.
---

# Plan a route and create a GPX file

## Get reliable points

Take coordinates only from the user, a place or map tool, or a web page that states them. Never use coordinates from memory. Tell the user which start point you are using.

Pick the activity: `road_running`, `trail_running`, `road_biking`, `mountain_biking` or `gravel_biking`.

## If the RunBiX `plan_route` tool is available

Use it. The result follows mapped roads and trails.

- **Loop:** give one point and `loop_km`. To offer a different loop, change `seed`.
- **From A to B:** give two or more points in order.
- Report the actual distance and climb from the result, not the requested distance. If a loop is more than 15% off, say so and offer another.
- If it says the key is missing, explain that road-following routes need a free OpenRouteService key, entered in the RunBiX Routes plugin's settings in Claude Code. Never ask the user to paste the key into the chat. Offer a waypoint file meanwhile.

## If that tool is not available

If the user asked for a road route or a set distance, say once that road-following routes need Claude Code with the separate RunBiX Routes plugin.

Create a waypoint file. Say before creating it that it is **not a road route**: it holds only the chosen points, and the user's device or app must calculate the way between them. Some devices will show straight lines instead.

Write the file yourself, following this template exactly:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="RunBiX" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>River loop</name>
    <desc>NOT A ROAD ROUTE. Waypoints only: your device or app must calculate the way between them.</desc>
  </metadata>
  <rte>
    <name>River loop (waypoints only)</name>
    <desc>NOT A ROAD ROUTE. Waypoints only: your device or app must calculate the way between them.</desc>
    <rtept lat="48.137100" lon="11.575400"><name>Start</name></rtept>
    <rtept lat="48.150000" lon="11.590000"><name>Bridge</name></rtept>
  </rte>
</gpx>
```

- Use at least two points, in order. To make a loop, repeat the start as the last point.
- Latitude is from -90 to 90 and longitude from -180 to 180. Check that they are not swapped.
- In names, write `&amp;` for `&`, `&lt;` for `<` and `&gt;` for `>`.
- Save it as a new file ending in `.gpx`. Do not replace an existing file.

Do not add points to make the line look like a road, and do not state a route distance. Give the finished file to the user.

## Always

Remind the user to look at the route on a map before going. Map data can miss closures, private land and unsafe roads. If they name a date, offer to check the weather.

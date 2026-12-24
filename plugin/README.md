# RunBiX for Claude

RunBiX scores the weather for running and biking, and creates GPX files for GPS watches, bike computers and route apps.

## Use it

- "Is tomorrow morning good for a run in Munich?"
- "Which day this week is best for a road ride in Zurich?"
- "Make a GPX file with these three places as waypoints."

## What works where

| Feature | Claude chat | Cowork | Claude Code |
| --- | --- | --- | --- |
| Weather scores | Yes | Yes | Yes |
| GPX with waypoints only | Yes | Yes | Yes |
| GPX that follows roads and trails | No | No | With the separate RunBiX Routes plugin |

A waypoint file is not a road route. Your device or app must calculate the way between the points.

## How the score works

Temperature, chance of rain, wind, humidity, UV and pollen are each rated against limits for the climate zone, then averaged. Biking gives rain and wind more weight. Factors missing from the forecast are left out and named. If any factor is Bad, the overall rating is never Good, whatever the percentage. Always check official warnings.

## Data

- Claude gets the forecast with the weather or search tools in your session. The two bundled Python scripts make no network calls, and the plugin starts no background program.
- GPX files are saved in your current project or working folder.

License: Apache 2.0

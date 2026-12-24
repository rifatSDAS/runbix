# RunBiX for Claude

RunBiX scores the weather for running and biking, and creates GPX files for GPS watches, bike computers and route apps.

## Use it

- "Is tomorrow morning good for a run in Munich?"
- "Which day this week is best for a road ride in Zurich?"
- "Make a 10 km running loop from this point as a GPX file."

## What works where

| Feature | Claude chat | Cowork | Claude Code |
| --- | --- | --- | --- |
| Weather scores | Yes | Yes | Yes |
| GPX with waypoints only | Yes | Yes | Yes |
| GPX that follows roads and trails | No | No | Yes, with your own key |

A waypoint file is not a road route. Your device or app must calculate the way between the points.

Road-following routes need Python 3.9 or later and a free OpenRouteService key from HeiGIT (https://account.heigit.org). In Claude Code, run `/plugin configure runbix@runbix` to enter the key. Do not paste it into a chat.

## How the score works

Temperature, chance of rain, wind, humidity, UV and pollen are each rated against limits for the climate zone, then averaged. Biking gives rain and wind more weight. Factors missing from the forecast are left out and named. If any factor is Bad, the overall rating is never Good, whatever the percentage. Always check official warnings.

## Data

- Claude gets the forecast with the weather or search tools in your session. The scoring script makes no network calls.
- Road-following routes send your route points and your OpenRouteService key to `api.heigit.org`. Nothing goes to the RunBiX author.
- GPX files are saved in your current project or working folder.

Route data: openrouteservice.org by HeiGIT. Map data: OpenStreetMap contributors.

License: Apache 2.0

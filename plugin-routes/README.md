# RunBiX Routes for Claude Code

Plans running and biking routes that follow mapped roads and trails, and saves them as GPX files for GPS watches, bike computers and route apps. It is an optional add-on to the RunBiX plugin and also works alone.

## Set up

You need Claude Code, Python 3.9 or later, and a free OpenRouteService key from HeiGIT (https://account.heigit.org).

    claude plugin marketplace add rifatSDAS/runbix
    claude plugin install runbix-routes@runbix

Then run `/plugin configure runbix-routes@runbix` in Claude Code and enter your key. Do not paste it into a chat.

## Use it

"Make a 10 km running loop from 48.0697, 11.5042 as a GPX file."

## What it runs and sends

- Claude Code starts `server/route_server.py`, a small Python program, on your computer. It uses only the Python standard library.
- It sends your route points, activity and key to `api.heigit.org`, and nothing anywhere else.
- It writes GPX files in your current project folder only, and never replaces an existing file.

Always look at a route on a map before you go. Map data can miss closures and unsafe roads.

Route data: openrouteservice.org by HeiGIT. Map data: OpenStreetMap contributors.

License: Apache 2.0

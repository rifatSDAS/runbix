<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/assets/runbix-logo-dark-background.svg">
    <img src="public/assets/runbix-logo-light-background.svg" alt="RunBiX" width="320">
  </picture>
</p>

# RunBiX

RunBiX is a web app that rates the weather for running and biking at any point on a map, plans routes, and has an AI assistant that answers questions about the forecast. Repository: <https://github.com/rifatSDAS/runbix>

## Features

- **Map**: Leaflet map with OpenStreetMap (default) and OpenTopoMap base layers, and OpenWeather overlays (temperature, clouds, precipitation, wind, pressure). Click the map or search for a place to pick a location. Place search runs only when you press Enter or click the search button, never while you type.
- **Current weather**: temperature, wind, humidity, visibility, sunrise and sunset in the location's local time, with Good / Moderate / Bad ratings for running and biking.
- **3-hourly forecast**: the next five 3-hour slots, each rated.
- **5-day forecast**: one rated entry per day.
- **Ratings**: temperature, precipitation chance, wind, humidity and UV are compared with limits for the climate zone (Equatorial, Mid-Latitude or Polar, chosen from latitude). Biking weights rain and wind more. A Bad factor stops the overall rating from being Good. Pollen is scored only if a measured value is supplied; the app does not estimate it.
- **Units**: metric or imperial, switchable per panel.
- **Route planner** (needs an OpenRouteService key): road running, trail running, road biking, mountain biking and gravel biking; start, end and waypoints picked on the map; editing by dragging; elevation profile with gain and loss; export as GPX, KML or GeoJSON; routes saved in the browser (local storage).
- **AI assistant**: chat about the conditions. Every message carries the location, local time, sunrise and sunset, the 3-hourly and 5-day forecasts with their ratings, and the current route if one is drawn. If you ask for the best time, the reply always names a slot from that forecast.
- **AI route planning**: type "20 km bike loop heading east" or "run to the old town"; the AI extracts activity, distance, direction and destination, and the backend plans the route.
- **Claude plugins** in `plugin/` and `plugin-routes/` (see below).

## Setup

Requirements: Python 3.9+, Node.js 18+, an [OpenWeather](https://openweathermap.org/api) API key, and for routes an [OpenRouteService](https://openrouteservice.org/dev/#/signup) key.

```bash
git clone https://github.com/rifatSDAS/runbix.git
cd runbix
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
npm install
cp .env.example .env             # then edit .env
```

Run both servers:

```bash
npm start
```

Open <http://localhost:8080>. The Flask API runs on port 5000. You can start them separately with `npm run server` and `npm run dev`.

For production, `npm run build` writes the frontend to `dist/`, and the Flask app serves it (for example with `PYTHONPATH=backend gunicorn --timeout 300 backend.app:app` from the project root).

Settings are read from `.env` (see [.env.example](.env.example)). `.env` is ignored by git; never commit it. API keys stay on the server and are masked in logs and error messages.

## AI providers

Choose the provider with `AI_PROVIDER` in `.env`. The default is `ollama`. Chat and AI route planning use the same provider.

| `AI_PROVIDER` | Needs in `.env` | Client and endpoint |
| --- | --- | --- |
| `ollama` (default) | `OLLAMA_API_URL`, `OLLAMA_MODEL` (optional `OLLAMA_FALLBACK_MODEL`, `OLLAMA_TIMEOUT`, default 120 seconds) | Local Ollama, `/api/generate` |
| `openai` | `OPENAI_API_KEY`, `OPENAI_MODEL` | OpenAI-compatible client, `https://api.openai.com/v1` |
| `gemini` | `GEMINI_API_KEY`, `GEMINI_MODEL` | OpenAI-compatible client, `https://generativelanguage.googleapis.com/v1beta/openai/` |
| `grok` | `GROK_API_KEY`, `GROK_MODEL` | OpenAI-compatible client, `https://api.x.ai/v1` |
| `anthropic` | `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Official Anthropic SDK |

- Model names are not built in. Set the one you want from the provider's current model list. If a key or model is missing, the API answers with HTTP 503 and a message naming the missing variable.
- Optional `<PROVIDER>_BASE_URL` overrides the endpoint (for a proxy or a compatible server). `AI_TIMEOUT` (seconds, default 60) applies to cloud providers.
- **When the AI fails**: if the model times out or returns an error, the backend answers with HTTP 503 and the app shows that the AI assistant is unavailable. There is no canned reply. Route planning still works without the AI sentence.
- **Privacy**: with a cloud provider (`openai`, `gemini`, `grok`, `anthropic`) your question, the selected location, the forecast and your current route are sent to that company. With `ollama` they stay on your machine or network.

For Ollama, install it from <https://ollama.com/> and pull a model, for example `ollama pull llama3.2:1b`.

## Privacy and third-party hosts

The app's fonts, icons, CSS and scripts are bundled into its own build and served from your server. The browser contacts only these other hosts:

| Host | When | What it learns |
| --- | --- | --- |
| `*.tile.openstreetmap.org` | Always (default base map) | Visitor IP address and the map area viewed |
| `*.tile.opentopomap.org` | Only if the OpenTopoMap layer is selected | Same |
| `nominatim.openstreetmap.org` | Only when the user presses Enter or clicks search | Visitor IP address and the search text |

Weather overlays, forecasts, routing and the AI assistant go through your own backend, which calls OpenWeather, OpenRouteService, Nominatim (place names for AI routes) and the selected AI provider. Those services see the backend's IP address and the coordinates or text sent. With a cloud AI provider, the chat text, location, forecast and route go to that company (see [AI providers](#ai-providers)). RunBiX stores no accounts and sets no cookies of its own. Check the terms of each service below before you run a public instance.

## Docker

```bash
cp .env.example .env             # add your keys
docker compose up --build
docker compose exec ollama ollama pull llama3.2:1b   # once, if you use ollama
```

The app is at <http://localhost:5000>. Compose starts the app and an Ollama container and points `OLLAMA_API_URL` at it. `.env` is passed at run time and is not copied into the image (`.dockerignore` excludes `.env` and `.git`). To use a cloud provider, set `AI_PROVIDER` and its key and model in `.env`. Ollama on CPU is slow; a small model is recommended.

## Tests

```bash
source .venv/bin/activate
pip install -r requirements-dev.txt
python -m pytest        # backend, no network: AI providers use mocked clients
npm test                # frontend (Jest)
npm run build           # production build
```

## Estimated values

- **UV index is estimated**, not measured. It is computed from latitude, cloud cover, time of year and time of day (0 at night). The API marks it in `estimated_fields`.
- **Pollen is not estimated.** It is used only when a measured value is supplied; the app has no pollen source.
- **5-day forecast** entries are built from OpenWeather's 3-hour data (mid-day conditions, averaged wind and humidity), not a separate daily product.
- **Running duration** is distance divided by a configured speed per activity (`data/routing_config.json`); biking uses the routing service's duration.
- Ratings are a simple rule-based score against regional limits, not medical or safety advice. Check official warnings.

## Known limits

- Forecast and ratings need the OpenWeather key; routing needs the OpenRouteService key (free tier quotas apply; the backend tracks a daily limit and caches routes for one hour).
- The 3-hourly view covers 15 hours; the forecast covers 5 days.
- Small local models (such as `llama3.2:1b`) can misparse route requests. A keyword parser fills gaps, and the best-time answer is checked against the forecast, but wording quality varies by model.
- AI loop routes are built from generated waypoints and rescaled once if the distance is off by more than 15 %, so the length is approximate.
- Saved routes live in the browser only.
- No user accounts and no rate limiting on the API: put it behind a proxy before exposing it publicly. See the license section for tile and geocoding services with usage limits.
- Network errors show a message in the panel; the app never shows made-up weather.

## Claude plugins

The repository is also a Claude plugin marketplace (`.claude-plugin/marketplace.json`) with two plugins:

- **runbix** (`plugin/`, [README](plugin/README.md)): skills only. `weather-check` scores forecasts for running and biking with the same rules as the app. `plan-route` creates GPX files from waypoints. It contains only instructions for Claude: no scripts and no background program.
- **runbix-routes** (`plugin-routes/`, [README](plugin-routes/README.md)): a local route server (`route_server.py`, Python standard library only) that lets Claude Code plan GPX routes that follow roads and trails. It needs your own free OpenRouteService key and sends route points, activity and key to `api.heigit.org`.

| Feature | Claude web chat | Cowork | Claude Code |
| --- | --- | --- | --- |
| Weather scores (`runbix`) | Yes | Yes | Yes |
| GPX with waypoints only (`runbix`) | Yes | Yes | Yes |
| GPX that follows roads and trails (`runbix-routes`) | No | No | Yes |

A waypoint file is not a road route: the device or app must calculate the way between the points. Road-following routes need the local server, which only Claude Code runs.

Install in Claude Code:

```bash
claude plugin marketplace add rifatSDAS/runbix
claude plugin install runbix@runbix
claude plugin install runbix-routes@runbix
```

`runbix-routes` is optional. After installing it, run `/plugin configure runbix-routes@runbix` and enter your OpenRouteService key; do not paste the key into a chat. Both plugins are Apache 2.0 licensed.

## Credits

- Weather data and weather map tiles: [OpenWeather](https://openweathermap.org/).
- Routing and elevation: [openrouteservice.org](https://openrouteservice.org/) by HeiGIT.
- Map data, base tiles and place search: [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
- Other tiles: [OpenTopoMap](https://opentopomap.org/) (CC-BY-SA, SRTM).
- Libraries: Leaflet and its plugins, Turf.js, Bootstrap, Font Awesome Free (icons CC BY 4.0, fonts OFL), Montserrat and Poppins (OFL, via Fontsource), Flask. Weather icons are Font Awesome Free SVGs.

## License

RunBiX is licensed under the [Apache License 2.0](LICENSE). The Claude plugins in `plugin/` and `plugin-routes/` are under the same license.

### Third-party terms to check before running a public instance

The code dependencies are permissively licensed, but several services this app calls have usage terms that a public deployment may breach. Review them before you publish a hosted version. This is a list of things to check, not legal advice.

| Item | Concern |
| --- | --- |
| OpenStreetMap standard tiles (`tile.openstreetmap.org`) | The [tile usage policy](https://operations.osmfoundation.org/policies/tiles/) allows light use only, forbids heavy or commercial-scale traffic, and the service can block you. Use a commercial or self-hosted tile provider for a busy site. Attribution is shown. |
| Nominatim search (`nominatim.openstreetmap.org`) | The [usage policy](https://operations.osmfoundation.org/policies/nominatim/) allows 1 request per second, forbids search-as-you-type and requires attribution. The search box sends a request only on Enter or click, at most one per second, and shows the attribution. The browser calls Nominatim directly, so the visitor's IP address and search text go to the OSMF servers; the backend's own lookups send an identifying `User-Agent` (set `NOMINATIM_USER_AGENT` for your deployment) and are limited to one per second. Heavy use needs your own Nominatim or a geocoding provider. |
| OpenTopoMap tiles | CC-BY-SA. Attribution is shown. Run on donated servers, so heavy use is discouraged. |
| OpenWeather (data and weather map tiles) | Free plan limits (calls per minute and per day) and attribution apply. OpenWeather publishes its data under open licences (CC BY-SA 4.0 / ODbL) with attribution and share-alike duties if you redistribute derived data. Check your plan and the current terms. |
| OpenRouteService | Free key has daily and per-minute quotas. Credit "openrouteservice.org by HeiGIT | OpenStreetMap contributors". Read the HeiGIT terms before offering routing to the public. |
| Fonts, icons and libraries | Served from this app's own build, with no Google Fonts or CDN. Montserrat and Poppins are OFL, Font Awesome Free fonts are OFL and icons CC BY 4.0 (keep the attribution), Leaflet and Bootstrap are BSD/MIT. |
| `leaflet-editable` | WTFPL. Permissive, but some organizations do not accept it. |
| `jsts` / `@turf/jsts` (pulled in by Turf) | EDL-1.0 OR EPL-1.0. EDL-1.0 is BSD-style, so this is fine. The npm license metadata is just not an SPDX name, so license scanners flag it. |
| Llama 3.2 (default Ollama model in the docs) | Not shipped here, but you pull it yourself. It has its own [Community License](https://www.llama.com/llama3_2/license/) and acceptable use policy. Choose another model if that does not suit you. |
| Cloud AI providers (OpenAI, Gemini, Grok, Anthropic) | Their API terms apply to you, including what they may do with the text you send. See [AI providers](#ai-providers) and the privacy note there. |

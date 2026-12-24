# Run & Bike Weather Forecast App

RunBiX is a web application that provides location-based weather forecasts specifically optimized for running and biking activities.
It analyzes weather conditions to provide personalized recommendations based on your location and climate zone.

## Features

### Weather & Forecasting
- **Interactive Map**: Select locations and draw routes using Leaflet.js
- **AI Assistant**: Get personalized advice for your running and biking plans
- **Customizable Units**: Toggle between metric (°C, km/h) and imperial (°F, mph) units
- **Comprehensive Factors**: Analyze temperature, precipitation, wind speed, humidity, and UV index
- **Climate Analysis**: Automatically identifies climate regions (Equatorial, Mid-Latitude, Polar)
- **Activity Ratings**: Rates conditions as Good, Moderate, or Bad for running and biking
- **Forecast Analysis**: Get 7-day forecasts with color-coded indications for running and biking conditions
- **5-Day Forecast**: Detailed forecast with activity-specific ratings
- **Hourly Forecasts**: Fine-grained hourly predictions
- **Astronomical Information**: Sun and moon data for your selected location

### Route Planning (NEW!)
- **Activity-Specific Routing**: Plan routes for road running, trail running, road biking, mountain biking, and gravel biking
- **Interactive Route Planning**: Click to pick start/end points and add waypoints on the map
- **Routing API**: OpenRouteService (API key required, 2000 req/day, elevation data, activity-specific profiles)
- **Route Editing**: Drag waypoints to modify routes, add/remove intermediate points
- **Elevation Profiles**: Visual elevation charts with gain/loss statistics
- **Turn-by-Turn Directions**: Detailed navigation instructions
- **Route Export**: Download routes as GPX, KML, or GeoJSON for Garmin/Strava/etc.
- **Save Routes**: Store favorite routes locally and load them anytime
- **Route Optimization**: Automatically find the best waypoint order

## Project Structure

The application is built with:

- **Backend**: Python Flask API
- **Frontend**: JavaScript with Webpack bundling
- **Mapping**: Leaflet.js with draw functionality
- **AI Assistant**: Local AI using Ollama with `llama3.2:1b` model
- **Weather Data**: OpenWeatherMap API

## Getting Started

### Prerequisites

- Python 3.8+
- Node.js 14+
- OpenWeather API key
- Ollama (for AI assistant features)

### Installation

1. Clone the repository

```bash
git clone https://github.com/yourusername/runbikx.git
cd runbix
```

2. Set up Python environment

```bash
python3 -m venv .venv
source .venv/bin/activate  # On Windows: .venv\\Scripts\\activate
pip install -r requirements.txt
```

3. Install JavaScript dependencies

```bash
npm install
```

4. Create a `.env` file with your API keys

```env
FLASK_APP=backend/app.py
FLASK_ENV=development
OPENWEATHER_API_KEY=your_openweather_api_key
OPENROUTE_API_KEY=your_openrouteservice_api_key
OLLAMA_ENDPOINT=http://localhost:11434/api/generate
OLLAMA_MODEL=llama3.2:1b
```

**Note**: Get a free OpenRouteService API key at <https://openrouteservice.org/dev/#/signup> (2000 requests/day). The API key is **required** for routing functionality.

5. Set up Ollama for AI assistant

Follow the instructions at https://ollama.com/ to install Ollama, then run:

```bash
ollama pull llama3.2:1b
```

### Running the App

1. Start the application (backend and frontend)

```bash
npm start
```

This will launch both the Flask backend server and the Webpack development server.

Or

2. Activate the Python virtual environment:

2.1 On macOS/Linux:

```bash
source .venv/bin/activate
```

2.2 On Windows:

```bash
.venv\Scripts\activate
```

Then, run the Flask app:

3. Start the Flask backend:

```bash
python backend/app.py
```

4. In a separate terminal, start the frontend dev server:

```bash
npm run dev
```

NOTE: Access the app at `http://localhost:8080`

### Building for Production

```bash
npm run build
```

The built files will be in `dist/` and can be served by the Flask app.

## How It Works

1. The app uses the user's location (either by browser geolocation or map selection) to determine the latitudinal position.
2. Based on the latitude, it identifies the climatic zone (Equatorial, Mid-Latitude, or Polar).
3. Weather forecasts are fetched from OpenWeather API for the selected location.
4. The algorithm compares the forecast data with standard conditions for the specific latitudinal region.
5. Conditions are rated as Good, Moderate, or Bad for running and biking activities with confidence percentages.
6. The AI assistant provides personalized advice based on the forecast and user queries.

## License

RunBiX is licensed under the [Apache License 2.0](LICENSE). The Claude plugin in `plugin/` is under the same license.

### Third-party terms to check before running a public instance

The code dependencies are permissively licensed, but several services this app calls have usage terms that a public deployment may breach. Review them before you publish a hosted version. This is a list of things to check, not legal advice.

| Item | Concern |
| --- | --- |
| Esri "Satellite" and "Terrain (ESRI Topo)" tiles (`server.arcgisonline.com`) | Esri's terms for ArcGIS basemaps are aimed at ArcGIS users with an account or API key. Using the public tile URLs without one in a public app may not be allowed. Highest risk: remove these layers or get an Esri key before going public. |
| OpenStreetMap standard tiles (`tile.openstreetmap.org`) | The [tile usage policy](https://operations.osmfoundation.org/policies/tiles/) allows light use only, forbids heavy or commercial-scale traffic, and the service can block you. Use a commercial or self-hosted tile provider for a busy site. Attribution is shown. |
| Nominatim search (`nominatim.openstreetmap.org`) | The [usage policy](https://operations.osmfoundation.org/policies/nominatim/) allows 1 request per second and forbids search-as-you-type. The map search box can send a request per keystroke, and it is called from the browser. Use your own Nominatim or a geocoding provider for a public site. |
| OpenTopoMap tiles | CC-BY-SA. Attribution is shown. Run on donated servers, so heavy use is discouraged. |
| OpenWeather (data and weather map tiles) | Free plan limits (calls per minute and per day) and attribution apply. OpenWeather publishes its data under open licences (CC BY-SA 4.0 / ODbL) with attribution and share-alike duties if you redistribute derived data. Check your plan and the current terms. |
| OpenRouteService | Free key has daily and per-minute quotas. Credit "openrouteservice.org by HeiGIT | OpenStreetMap contributors". Read the HeiGIT terms before offering routing to the public. |
| Google Fonts and CDNs (`fonts.googleapis.com`, unpkg, jsDelivr, cdnjs) | Fonts are open licensed (OFL), but the visitor's browser contacts Google and the CDNs, which can matter under EU privacy law. Self-host them if that is a problem. Font Awesome Free needs its attribution kept (icons CC BY 4.0). |
| `leaflet-editable` | WTFPL. Permissive, but some organizations do not accept it. |
| `jsts` / `@turf/jsts` (pulled in by Turf) | EDL-1.0 OR EPL-1.0. EDL-1.0 is BSD-style, so this is fine. The npm license metadata is just not an SPDX name, so license scanners flag it. |
| Llama 3.2 (default Ollama model in the docs) | Not shipped here, but you pull it yourself. It has its own [Community License](https://www.llama.com/llama3_2/license/) and acceptable use policy. Choose another model if that does not suit you. |
| Cloud AI providers (OpenAI, Gemini, Grok, Anthropic) | Their API terms apply to you, including what they may do with the text you send. See the AI provider section of this README. |

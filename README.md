# Run & Bike Weather Forecast App

RunBiX is a web application that provides location-based weather forecasts specifically optimized for running and biking activities.
It analyzes weather conditions to provide personalized recommendations based on your location and climate zone.

## Features

### Weather & Forecasting
- **Interactive Map**: Select locations and draw routes using Leaflet.js
- **AI Assistant**: Get personalized advice for your running and biking plans
- **Customizable Units**: Toggle between metric (°C, km/h) and imperial (°F, mph) units
- **Comprehensive Factors**: Analyze temperature, precipitation, wind speed, humidity, UV index, and pollen
- **Climate Analysis**: Automatically identifies climate regions (Equatorial, Mid-Latitude, Polar)
- **Activity Ratings**: Rates conditions as Good, Moderate, or Bad for running and biking
- **Forecast Analysis**: Get 7-day forecasts with color-coded indications for running and biking conditions
- **5-Day Forecast**: Detailed forecast with activity-specific ratings
- **Hourly Forecasts**: Fine-grained hourly predictions
- **Astronomical Information**: Sun and moon data for your selected location

### Route Planning (NEW!)
- **Activity-Specific Routing**: Plan routes for road running, trail running, road biking, mountain biking, and gravel biking
- **Interactive Route Planning**: Click to pick start/end points and add waypoints on the map
- **Dual Routing APIs**:
  - Primary: OpenRouteService (2000 req/day, elevation data, activity-specific profiles)
  - Fallback: OSRM (unlimited, free, generic profiles)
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

This project is licensed under the MIT License - see the LICENSE file for details.
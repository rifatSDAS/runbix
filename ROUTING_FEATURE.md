# RunBiX Routing Feature - Setup Guide

## Overview
The routing feature allows users to plan running and biking routes with activity-specific profiles.

## Phase 1 Implementation Complete ✅

### Backend Components
- **routing_service.py**: OpenRouteService integration
- **Routing endpoints**:
  - `GET /api/routing/profiles` - Get available activity profiles
  - `POST /api/routing/plan` - Plan a route between points
  - `POST /api/routing/optimize` - Optimize waypoint order
  - `POST /api/routing/elevation` - Get elevation profile

### Frontend Components
- **RoutePlanner.js**: Interactive route planning UI
- **Routing Panel**: Pick start/end points, add waypoints, plan routes
- **Map Integration**: Route visualization, markers, GPX/KML export

### Configuration
- **routing_config.json**: Activity profiles and API settings
- **Activity Types**:
  - Road Running
  - Trail Running
  - Road Biking
  - Mountain Biking
  - Gravel Biking

## Setup Instructions

### 1. Get OpenRouteService API Key (Free)
1. Visit: https://openrouteservice.org/dev/#/signup
2. Create a free account
3. Generate an API key (2000 requests/day free)
4. Add to `.env` file:
   ```
   OPENROUTE_API_KEY=your_api_key_here
   ```

### 2. Install Dependencies
```bash
npm install
pip install -r requirements.txt
```

### 3. Run the Application
```bash
npm start
```

## Usage

### Planning a Route
1. Click the "🚴 Route Planner" button on the map
2. Select activity type (Road Running, Trail Running, etc.)
3. Click "Pick on Map" for start point, then click map
4. Click "Pick on Map" for end point, then click map
5. (Optional) Add waypoints with "+ Add Waypoint" button
6. Click "Plan Route" button
7. View route summary: distance, duration, elevation gain/loss
8. Export as GPX or KML for Garmin/Strava

### Features
- **Activity-Specific Routing**: Different route profiles for each activity type
- **Route Caching**: 1-hour cache to reduce API calls
- **Rate Limiting**: In-memory counter of daily OpenRouteService calls
- **Elevation Data**: Get elevation gain/loss for trails/mountains
- **GPX/KML Export**: Export routes for GPS devices

## API Behavior

### Primary: OpenRouteService
- API key required (`OPENROUTE_API_KEY`)
- Activity-specific profiles (foot-walking, foot-hiking, cycling-road, cycling-mountain, cycling-regular)
- Provides elevation data
- 2000 requests/day free tier
- Avoids specific surface types based on activity

## Technical Details

### Route Planning Flow
1. User selects start/end points on map
2. Frontend sends POST to `/api/routing/plan`
3. Backend checks cache (1 hour expiry)
4. If not cached:
   - Call OpenRouteService (requires API key and remaining daily quota)
5. Return GeoJSON geometry with route data
6. Frontend displays route on map with Leaflet

### Data Format
Response from `/api/routing/plan`:
```json
{
  "success": true,
  "provider": "openrouteservice",
  "activity_type": "Road Running",
  "geometry": {
    "type": "LineString",
    "coordinates": [[lon, lat], [lon, lat], ...]
  },
  "distance_km": 10.5,
  "duration_minutes": 60,
  "elevation_gain_m": 150,
  "elevation_loss_m": 140,
  "color": "#3498db",
  "instructions": [...]
}
```

## Phase 2 Implementation Complete ✅

### Enhanced UI Features
- ✅ Route editing with Leaflet.Editable
- ✅ Draggable waypoints
- ✅ Elevation profile charts with distance labels
- ✅ Fullscreen map support
- ✅ Route export (GPX, KML, GeoJSON)
- ✅ Save/load routes locally

## Phase 3 Implementation Complete ✅

### AI Integration Features
- ✅ **Natural Language Route Requests**: Ask for routes in plain English
  - Examples: 
    - "Plan a 15km road running route from here"
    - "Suggest a good cycling route for today's weather"
    - "Trail run to the park and back, about 8k"
    - "10 mile mountain bike loop with hills"
- ✅ **Smart Route Parsing**: AI extracts:
  - Activity type (road running, trail running, biking types)
  - Distance (supports km, miles, or just numbers)
  - Start location ("from here", "from current location")
  - Round trip detection ("loop", "back", "round trip")
  - Elevation preferences ("flat", "hilly", "mountainous")
- ✅ **Weather-Aware Route Suggestions**: 
  - Considers current temperature, wind, precipitation
  - Suggests optimal routes based on conditions
  - Recommends time of day (morning for hot weather, etc.)
  - Activity-specific weather advice
- ✅ **Location-Based Planning**: 
  - Uses current GPS location or map selection
  - Generates routes considering local terrain
  - Weather forecast integration for better suggestions

### Using AI Route Planning
1. Open Route Planner panel
2. Find the "🤖 AI Route Assistant" section
3. Type your request in natural language:
   - "Plan a 15km road running route from here"
   - "Suggest a cycling route for today's weather, about 20km"
   - "Mountain bike trail with hills, 12 miles round trip"
4. Click "🤖 Calculate Route with AI"
5. AI will:
   - Parse your request
   - Consider current weather conditions
   - Suggest optimal route parameters
   - Auto-fill start/end points if applicable
   - Provide weather-specific advice

### AI provider
AI route planning uses the provider chosen by `AI_PROVIDER` in `.env` (`ollama` by default, or `openai`, `gemini`, `grok`, `anthropic`; see [.env.example](.env.example) and the README). The same provider parses the request and writes the one-line confirmation. A cloud provider receives the request text, the location and the forecast. If the provider's key or model is missing, the endpoint returns HTTP 503 naming the missing variable.

### API Endpoints
- `POST /api/routing/ai-plan`: AI-powered route planning
  - Request: `{ message, location, forecast, context }` (`context` is optional; it carries timezone, sunrise, sunset, the 3-hourly forecast and the current route, as for chat)
  - Response: `{ parsed_request, suggested_route, ai_explanation, weather_considerations }`

- `POST /api/assistant/chat`: chat. Request: `{ message, location, forecast, context }`. Response: `{ response }`

## Next Steps (Phase 4-5)
NOTE: These features are planned for future releases. Specific timelines are yet to be determined.
These features are planned for mobile app first before web app.
### Phase 4: Optimization
- Multi-point route optimization (the `/api/routing/optimize` endpoint exists but is not used by the UI)
- Advanced round-trip generation algorithms
- Avoid specific areas/zones
- Favorite routes and patterns

### Phase 5: Advanced Features
- Turn-by-turn voice navigation
- Real-time route updates
- Route comparison and analytics
- Share routes with others
- Community route recommendations

## Troubleshooting

### "No route found" Error
- Check that start/end points are accessible by selected activity type
- Try different activity profile
- Check console for API errors

### Rate Limit Reached
- Wait until next day for OpenRouteService quota reset
- Consider upgrading OpenRouteService plan for more requests

### Elevation Data Missing
- Comes from OpenRouteService; routes without it show "Elevation data not available"

## Dependencies
- **leaflet-routing-machine**: Route planning UI
- **polyline**: Decode route geometries (not @mapbox/polyline)
- GPX, KML and GeoJSON export is written in plain JavaScript (`RouteExporter.js`); no `togpx` or `tokml` package is used
- **@turf/turf**: Geospatial operations
- **leaflet.elevation**: Elevation profile charts (Phase 2)
- **leaflet-editable**: Route editing (Phase 2)

## Architecture
```
Frontend (src/components/routing/)
├── RoutePlanner.js - Main UI component
├── RouteEditor.js - (Phase 2) Route editing
├── ElevationProfile.js - (Phase 2) Elevation charts
└── RouteExporter.js - (Phase 2) Export functionality

Backend (backend/services/)
├── routing_service.py - Main routing logic
└── ai_service.py / ai_providers.py - AI route parsing and chat (all providers)

Configuration (data/)
└── routing_config.json - Activity profiles & API config
```

## Notes
- **No Mapbox Dependencies**: Uses `polyline` package, not `@mapbox/polyline`
- **Project Structure**: Follows existing Flask/Webpack/Leaflet architecture
- **OpenRouteService**: Routing API with activity-specific profiles
- **Caching**: Reduces API calls, 1-hour expiry
- **Rate Limiting**: Smart tracking prevents quota overages

---

**Implementation Status**: Phases 1-3 complete. Phases 4-5 are planned.

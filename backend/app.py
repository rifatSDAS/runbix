from flask import Flask, request, jsonify, send_from_directory, Response
import os
import json
import requests
from datetime import datetime
from utils.env import load_env

# Must run before the service modules are imported: they read the environment.
load_env()

from services.weather_service import WeatherService, local_datetime
from services.ai_service import AIService
from services.ai_providers import AIConfigError, AIUnavailableError, provider_name
from services.routing_service import routing_service
from utils.geo_utils import identify_region
from utils.forecast import analyze_conditions
from utils.redact import redact_secrets, install_log_redaction
import logging


# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)

install_log_redaction()

app = Flask(__name__, static_folder="../dist", static_url_path="")
app.logger.setLevel(logging.INFO)

from flask_cors import CORS

ALLOWED_ORIGINS = [
    o.strip()
    for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:8080").split(",")
    if o.strip()
]

CORS(app, resources={r"/api/*": {"origins": ALLOWED_ORIGINS, "methods": ["GET", "POST", "OPTIONS"], "allow_headers": ["Content-Type"]}})

# Initialize services
weather_service = WeatherService(api_key=os.getenv("OPENWEATHER_API_KEY"))
ai_service = AIService(api_url=os.getenv("OLLAMA_API_URL"))

# Load standard data
with open("data/standard_data.json", "r") as f:
    standard_data = json.load(f)


def build_chat_context(data):
    """Turn the page's chat payload into the context the AI prompt uses.

    The browser sends timezone (seconds from UTC), sunrise/sunset (unix time),
    the 3-hourly forecast and the current route. Local time is computed here.
    """
    from datetime import datetime, timezone as _tz
    raw = (data or {}).get("context") or {}
    ctx = {"hourly": raw.get("hourly") or [], "route": raw.get("route")}
    try:
        offset = int(raw.get("timezone"))
    except (TypeError, ValueError):
        offset = None
    if offset is not None:
        now = local_datetime(int(datetime.now(_tz.utc).timestamp()), offset)
        ctx["local_time"] = now.strftime("%a %d %b %Y %H:%M")
        for key in ("sunrise", "sunset"):
            try:
                ctx[key] = local_datetime(int(raw[key]), offset).strftime("%H:%M")
            except (KeyError, TypeError, ValueError):
                pass
    return ctx


@app.errorhandler(AIConfigError)
def handle_ai_config_error(e):
    return jsonify({"error": str(e), "ai_provider_error": True}), 503


@app.errorhandler(AIUnavailableError)
def handle_ai_unavailable(e):
    return jsonify({"error": str(e), "ai_unavailable": True}), 503


@app.route("/")
def index():
    return send_from_directory("../dist", "index.html")


@app.route("/api/weather/current", methods=["GET"])
def get_current_weather():
    """Get current weather for a location"""
    try:
        lat = request.args.get("lat", type=float)
        lon = request.args.get("lon", type=float)

        if not lat or not lon:
            return jsonify({"error": "Missing lat/lon parameters"}), 400

        weather_data = weather_service.get_current_weather(lat, lon)

        # Add region information
        region = identify_region(lat)
        weather_data["region"] = region

        # Calculate running/biking activity ratings using same logic as forecast
        try:
            region_standards = standard_data.get(region["name"], standard_data["Mid-Latitude"])
            factors = {
                "temperature": weather_data["temperature"],
                "wind_speed": weather_data["wind_speed"],
                "humidity": weather_data["humidity"],
                "precipitation": weather_data["precipitation"],
                "uv_index": weather_data.get("uv_index", 3),
            }
            ratings = analyze_conditions(factors, region_standards)
            weather_data["running"] = ratings["running"]
            weather_data["biking"] = ratings["biking"]
            # UV comes from the same estimator as the forecast, not a measurement
            weather_data["estimated_fields"] = ["uv_index"]
        except Exception as e:
            app.logger.error(f"Error calculating activity ratings: {redact_secrets(str(e))}")
            weather_data["running"] = {"rating": "--", "confidence": 0}
            weather_data["biking"] = {"rating": "--", "confidence": 0}

        return jsonify(weather_data)
    except Exception as e:
        return jsonify({"error": redact_secrets(str(e))}), 500

@app.route("/api/weather/forecast", methods=["GET"])
def get_weather_forecast():
    """Get weather forecast with running/biking ratings"""
    try:
        # Get lat and lon parameters and explicitly convert to float
        try:
            lat = float(request.args.get("lat", ""))
            lon = float(request.args.get("lon", ""))
        except (TypeError, ValueError) as e:
            return jsonify({"error": f"Invalid lat/lon parameters: {redact_secrets(str(e))}"}), 400

        if not lat or not lon:
            return jsonify({"error": "Missing lat/lon parameters"}), 400

        # Get raw forecast data
        forecast_data = weather_service.get_forecast(lat, lon)

        # Identify region
        region = identify_region(lat)

        # Process forecast data with our algorithm
        processed_forecast = []

        for day_data in forecast_data:
            # Get standard data for this region
            region_standards = standard_data.get(
                region["name"], standard_data["Mid-Latitude"]
            )

            # Analyze conditions
            ratings = analyze_conditions(day_data["factors"], region_standards)

            # Add ratings to forecast data
            day_data["running"] = ratings["running"]
            day_data["biking"] = ratings["biking"]
            day_data["factor_ratings"] = ratings["factor_ratings"]

            processed_forecast.append(day_data)

        return jsonify(
            {
                "location": {
                    "lat": lat,
                    "lon": lon,
                    "region": region["name"],
                    "climate": region["climate"],
                },
                "forecast": processed_forecast,
            }
        )
    except Exception as e:
        app.logger.error(f"Error in get_weather_forecast: {redact_secrets(str(e))}")
        return jsonify({"error": redact_secrets(str(e))}), 500


ALLOWED_TILE_LAYERS = {
    "clouds_new", "precipitation_new", "pressure_new", "wind_new", "temp_new",
}


@app.route("/api/weather/tile/<layer_type>/<int:z>/<int:x>/<int:y>", methods=["GET"])
def get_weather_tile(layer_type, z, x, y):
    """Proxy for weather map tiles to hide API key"""
    if layer_type not in ALLOWED_TILE_LAYERS:
        return jsonify({"error": f"Unsupported tile layer: {layer_type}"}), 400
    try:
        # Get API key from environment variables
        api_key = os.getenv("OPENWEATHER_API_KEY")

        if not api_key:
            return jsonify({"error": "API key not configured"}), 500

        # Construct the OpenWeatherMap tile URL
        url = f"https://tile.openweathermap.org/map/{layer_type}/{z}/{x}/{y}.png?appid={api_key}"

        # Fetch the tile from OpenWeatherMap
        response = requests.get(url, stream=True)
        response.raise_for_status()

        # Return the tile with appropriate headers
        headers = {
            "Content-Type": response.headers.get("Content-Type", "image/png"),
            "Cache-Control": "public, max-age=3600",  # Cache for 1 hour
        }

        return Response(response.content, headers=headers)
    except Exception as e:
        return jsonify({"error": redact_secrets(str(e))}), 500


@app.route("/api/assistant/chat", methods=["POST"])
def chat_with_assistant():
    """Chat with the AI assistant"""
    try:
        data = request.json
        
        app.logger.info("Received chat request")
        app.logger.debug(f"Request data: {data}")

        if not data or "message" not in data:
            return jsonify({"error": "Missing message in request"}), 400

        user_message = data["message"]
        location_info = data.get("location", {})
        forecast_data = data.get("forecast", [])
        
        app.logger.info(f"Processing message: {user_message[:100]}...")

        # Generate AI response
        response = ai_service.generate_response(
            user_message, location_info, forecast_data,
            context=build_chat_context(data),
        )
        
        app.logger.info("Successfully generated response")
        return jsonify({"response": response})
    except (AIConfigError, AIUnavailableError):
        raise
    except Exception as e:
        app.logger.error(f"Error in chat_with_assistant: {redact_secrets(str(e))}")
        app.logger.exception("Full exception details:")
        return jsonify({"error": redact_secrets(str(e))}), 500


@app.route("/api/region", methods=["GET"])
def get_region_info():
    """Get region information based on latitude"""
    try:
        lat = request.args.get("lat", type=float)

        if not lat:
            return jsonify({"error": "Missing lat parameter"}), 400

        region = identify_region(lat)
        return jsonify(region)
    except Exception as e:
        return jsonify({"error": redact_secrets(str(e))}), 500


@app.route("/api/assistant/test", methods=["GET"])
def test_ollama_connection():
    """Check the configured AI provider. Never returns keys."""
    try:
        name = provider_name()
        if name != "ollama":
            from services.ai_providers import cloud_settings
            _, model = cloud_settings(name)  # raises AIConfigError if incomplete
            return jsonify({"status": "configured", "provider": name, "model": model})
        api_url = os.getenv("OLLAMA_API_URL", "http://localhost:11434")
        model = os.getenv("OLLAMA_MODEL", "llama2")

        # First, check if we can access Ollama API at all
        try:
            conn_response = requests.get(f"{api_url}/api/tags", timeout=5)
            conn_response.raise_for_status()
            available_models = conn_response.json().get("models", [])

            # Next, check if our model is available
            model_available = any(m.get("name") == model for m in available_models)

            # Try a minimal generation request
            test_prompt = "Hello, this is a test."
            generate_url = f"{api_url}/api/generate"

            data = {
                "model": model,
                "prompt": test_prompt,
                "stream": False,
                "temperature": 0.7,
                "max_tokens": 10,  # Keep it small for quick testing
            }

            gen_response = requests.post(generate_url, json=data, timeout=10)
            gen_response.raise_for_status()

            return jsonify(
                {
                    "status": "success",
                    "ollama_api": api_url,
                    "connection": "successful",
                    "available_models": [m.get("name") for m in available_models],
                    "requested_model": model,
                    "model_available": model_available,
                    "test_generation": "successful",
                    "response_sample": gen_response.json().get("response", "")[:50],
                }
            )

        except requests.RequestException as e:
            error_msg = redact_secrets(str(e))
            status_code = (
                e.response.status_code
                if hasattr(e, "response") and e.response is not None
                else "unknown"
            )
            return jsonify(
                {
                    "status": "error",
                    "ollama_api": api_url,
                    "connection": "failed",
                    "error": error_msg,
                    "status_code": status_code,
                    "details": "Could not connect to Ollama API",
                    "suggestions": [
                        "Check if Ollama is running",
                        "Verify the API URL is correct",
                        "Ensure no firewall is blocking the connection",
                        "Check Ollama logs for errors",
                    ],
                }
            ), 500

    except Exception as e:
        return jsonify(
            {
                "status": "error",
                "error": redact_secrets(str(e)),
                "details": "Error testing Ollama connection",
                "suggestions": [
                    "Check server logs for more details",
                    "Verify environment variables are correctly set",
                ],
            }
        ), 500

@app.route("/api/weather/hourly")
def get_hourly_forecast():
    """Get 3-hourly weather forecast from OpenWeatherMap API"""
    try:
        lat = request.args.get("lat", type=float)
        lon = request.args.get("lon", type=float)

        if lat is None or lon is None:
            return jsonify({"error": "Missing latitude or longitude"}), 400

        # OpenWeatherMap 5-day/3-hour forecast API endpoint
        url = f"https://api.openweathermap.org/data/2.5/forecast"
        params = {
            "lat": lat,
            "lon": lon,
            "appid": os.getenv(
                "OPENWEATHER_API_KEY"
            ),  # Use the same method as your other services
            "units": "metric",
        }

        response = requests.get(url, params=params)
        response.raise_for_status()
        data = response.json()

        # Determine region for rating calculations
        region = identify_region(lat)
        region_name = region["name"]

        # Process the 3-hourly forecast data
        processed_forecast = []

        tz_offset = (data.get("city") or {}).get("timezone", 0)

        # Take only the first 5 entries (15 hours)
        for item in data["list"][:5]:
            # Convert timestamp to the location's local time
            dt = local_datetime(item["dt"], tz_offset)

            # Extract weather factors
            temp_celsius = round(item["main"]["temp"], 1)
            temp_fahrenheit = round((temp_celsius * 9 / 5) + 32, 1)

            # Calculate precipitation percentage from POP (Probability of Precipitation)
            precipitation = round(item.get("pop", 0) * 100)  # Convert 0-1 to 0-100%

            wind_speed_ms = item["wind"]["speed"]
            wind_speed_kmh = round(wind_speed_ms * 3.6, 1)
            wind_speed_mph = round(wind_speed_kmh * 0.621371, 1)

            humidity = item["main"]["humidity"]

            # UV comes from the same estimator as the 5-day forecast
            uv_index = weather_service._estimate_uv_index(
                float(item["clouds"]["all"]), lat, dt, is_night=item.get("sys", {}).get("pod") == "n",
                lon=lon, timestamp=item["dt"],
            )

            # Prepare the processed entry
            entry = {
                "date": dt.isoformat(),
                "factors": {
                    "temperature": {
                        "celsius": temp_celsius,
                        "fahrenheit": temp_fahrenheit,
                    },
                    "precipitation": precipitation,
                    "wind_speed": {"kmh": wind_speed_kmh, "mph": wind_speed_mph},
                    "humidity": humidity,
                    "uv_index": uv_index,
                },
                "weather_description": item["weather"][0]["description"].title(),
                "weather_icon": item["weather"][0]["icon"],
                "estimated_fields": ["uv_index"],
            }

            # Calculate activity ratings using your existing function
            region_standards = standard_data.get(
                region_name, standard_data["Mid-Latitude"]
            )
            ratings = analyze_conditions(entry["factors"], region_standards)

            entry["running"] = ratings["running"]
            entry["biking"] = ratings["biking"]
            entry["factor_ratings"] = ratings["factor_ratings"]

            processed_forecast.append(entry)

        return jsonify(
            {
                "location": {"lat": lat, "lng": lon, "region": region_name},
                "forecast": processed_forecast,
            }
        )

    except requests.RequestException as e:
        app.logger.error(f"OpenWeatherMap API error: {redact_secrets(e)}")
        return jsonify({"error": "Weather service unavailable"}), 503
    except Exception as e:
        app.logger.error(f"Error processing hourly forecast: {redact_secrets(e)}")
        return jsonify({"error": "Internal server error"}), 500


def calculate_activity_ratings(factors, region):
    """Calculate running and biking ratings based on factors and region"""
    from utils.forecast import (
        analyze_conditions_for_region,
    )  # Import your existing function

    # Use your existing rating calculation logic
    # This should match the logic in your existing forecast processing

    # For now, simplified version:
    temp = factors["temperature"]["celsius"]
    precip = factors["precipitation"]
    wind = factors["wind_speed"]["kmh"]
    humidity = factors["humidity"]
    uv = factors["uv_index"]

    # Simplified rating calculation
    def get_factor_rating(value, good_range, moderate_range):
        if isinstance(good_range, list) and len(good_range) == 2:
            if good_range[0] <= value <= good_range[1]:
                return 2
        elif value <= good_range:
            return 2

        if isinstance(moderate_range, list) and len(moderate_range) == 2:
            if moderate_range[0] <= value <= moderate_range[1]:
                return 1
        elif value <= moderate_range:
            return 1

        return 0

    # Region-specific thresholds (simplified)
    if region == "Equatorial":
        temp_rating = get_factor_rating(temp, [18, 27], [27, 32])
    elif region == "Polar":
        temp_rating = get_factor_rating(temp, [10, 16], [2, 10])
    else:  # Mid-Latitude
        temp_rating = get_factor_rating(temp, [10, 22], [2, 29])

    precip_rating = get_factor_rating(precip, 20, 50)
    wind_rating = get_factor_rating(wind, 16, 24)
    humidity_rating = get_factor_rating(humidity, [40, 60], [60, 80])
    uv_rating = get_factor_rating(uv, 5, 8)

    # Calculate overall ratings
    running_score = (
        (
            temp_rating
            + precip_rating
            + wind_rating
            + humidity_rating
            + uv_rating
        )
        / 10
        * 100
    )

    # Fixed biking score calculation with proper weighted maximum
    biking_weighted_total = (
        temp_rating * 1.0
        + precip_rating * 1.5
        + wind_rating * 1.5
        + humidity_rating * 1.0
        + uv_rating * 1.0
    )
    biking_weighted_max = (
        2.0 * 1.0  # temp max * weight
        + 2.0 * 1.5  # precip max * weight
        + 2.0 * 1.5  # wind max * weight
        + 2.0 * 1.0  # humidity max * weight
        + 2.0 * 1.0  # uv max * weight
    )
    biking_score = (biking_weighted_total / biking_weighted_max) * 100

    # Clamp scores between 0 and 100
    running_score = min(100, max(0, running_score))
    biking_score = min(100, max(0, biking_score))

    def get_rating_label(score):
        if score >= 80:
            return "Good"
        elif score >= 40:
            return "Moderate"
        else:
            return "Bad"

    return {
        "running": {
            "rating": get_rating_label(running_score),
            "confidence": round(running_score),
        },
        "biking": {
            "rating": get_rating_label(biking_score),
            "confidence": round(biking_score),
        },
    }


# ========================== ROUTING ENDPOINTS ==========================

@app.route("/api/routing/profiles", methods=["GET"])
def get_routing_profiles():
    """Get available routing activity profiles"""
    try:
        profiles = routing_service.get_activity_profiles()
        return jsonify(profiles), 200
    except Exception as e:
        app.logger.error(f"Error getting routing profiles: {redact_secrets(str(e))}")
        return jsonify({"error": "Failed to get routing profiles"}), 500


@app.route("/api/routing/plan", methods=["POST"])
def plan_route():
    """
    Plan a route between start and end points
    
    Request body:
    {
        "start": {"lat": 1.35, "lon": 103.82},
        "end": {"lat": 1.37, "lon": 103.85},
        "activity_type": "road_running",
        "waypoints": [{"lat": 1.36, "lon": 103.83}],  // optional
        "preferences": {  // optional
            "distance_target": 10,
            "elevation_gain": "moderate",
            "avoid_highways": true
        }
    }
    """
    try:
        data = request.get_json()
        
        # Validate required fields
        if not data or 'start' not in data or 'end' not in data or 'activity_type' not in data:
            return jsonify({
                "error": "Missing required fields: start, end, activity_type"
            }), 400
        
        start = (data['start']['lat'], data['start']['lon'])
        end = (data['end']['lat'], data['end']['lon'])
        activity_type = data['activity_type']
        
        # Optional waypoints
        waypoints = None
        if 'waypoints' in data and data['waypoints']:
            waypoints = [(wp['lat'], wp['lon']) for wp in data['waypoints']]
        
        preferences = data.get('preferences', {})
        
        # Plan the route
        app.logger.info(f"Planning {activity_type} route from {start} to {end}")
        result = routing_service.plan_route(
            start=start,
            end=end,
            activity_type=activity_type,
            waypoints=waypoints,
            preferences=preferences
        )
        
        if result.get('error'):
            return jsonify(result), 400
        
        return jsonify(result), 200
        
    except Exception as e:
        app.logger.error(f"Error planning route: {redact_secrets(str(e))}", exc_info=True)
        return jsonify({"error": f"Failed to plan route: {redact_secrets(str(e))}"}), 500


@app.route("/api/routing/optimize", methods=["POST"])
def optimize_route():
    """
    Optimize waypoint order for a multi-point route
    
    Request body:
    {
        "points": [
            {"lat": 1.35, "lon": 103.82},
            {"lat": 1.36, "lon": 103.83},
            {"lat": 1.37, "lon": 103.85}
        ],
        "activity_type": "road_biking",
        "round_trip": true
    }
    """
    try:
        data = request.get_json()
        
        if not data or 'points' not in data or 'activity_type' not in data:
            return jsonify({
                "error": "Missing required fields: points, activity_type"
            }), 400
        
        points = [(p['lat'], p['lon']) for p in data['points']]
        activity_type = data['activity_type']
        round_trip = data.get('round_trip', False)
        
        if len(points) < 2:
            return jsonify({"error": "Need at least 2 points"}), 400
        
        app.logger.info(f"Optimizing {len(points)} waypoints for {activity_type}")
        result = routing_service.optimize_waypoints(
            points=points,
            activity_type=activity_type,
            round_trip=round_trip
        )
        
        if result.get('error'):
            return jsonify(result), 400
        
        return jsonify(result), 200
        
    except Exception as e:
        app.logger.error(f"Error optimizing route: {redact_secrets(str(e))}", exc_info=True)
        return jsonify({"error": f"Failed to optimize route: {redact_secrets(str(e))}"}), 500


# ---------------------------------------------------------------------------
# Helpers for AI route planning
# ---------------------------------------------------------------------------
import math as _math
import random as _random

# Maps cardinal/intercardinal direction names to compass bearings (degrees)
_BEARING_MAP = {
    "north": 0, "northeast": 45, "east": 90, "southeast": 135,
    "south": 180, "southwest": 225, "west": 270, "northwest": 315,
}


def _make_loop_waypoints(start, distance_km, bearing_deg=0):
    """
    Build three intermediate waypoints for a square-ish loop of *distance_km*
    oriented toward *bearing_deg* (0 = north, 90 = east, …).

    The loop visits:
      wp1  – forward one side
      wp2  – forward-right corner
      wp3  – right of start
    and closes back at *start* via ORS.
    """
    lat, lon = start
    side_km = distance_km / 4.0
    lat_per_km = 1.0 / 111.0
    lon_per_km = 1.0 / (111.0 * _math.cos(_math.radians(lat)))

    rad = _math.radians(bearing_deg)
    # Forward unit vector (lat, lon components)
    fwd = (_math.cos(rad), _math.sin(rad))
    # Right-perpendicular unit vector
    rgt = (-_math.sin(rad), _math.cos(rad))

    def _offset(dlat_km, dlon_km):
        return (lat + dlat_km * lat_per_km, lon + dlon_km * lon_per_km)

    wp1 = _offset(fwd[0] * side_km,                   fwd[1] * side_km)
    wp2 = _offset(fwd[0] * side_km + rgt[0] * side_km, fwd[1] * side_km + rgt[1] * side_km)
    wp3 = _offset(rgt[0] * side_km,                   rgt[1] * side_km)
    return [wp1, wp2, wp3]


def _scale_waypoints(start, waypoints, scale):
    """Scale waypoint offsets from *start* by *scale* factor."""
    return [
        (start[0] + (wp[0] - start[0]) * scale,
         start[1] + (wp[1] - start[1]) * scale)
        for wp in waypoints
    ]


@app.route("/api/routing/ai-plan", methods=["POST"])
def ai_plan_route():
    """
    AI-powered route planning from natural language request
    
    Request body:
    {
        "message": "Plan a 15km road running route from here",
        "location": {
            "lat": 40.7128,
            "lon": -74.0060,
            "name": "New York"
        },
        "forecast": [...] // Optional weather forecast data
    }
    
    Response:
    {
        "parsed_request": {
            "activity_type": "road_running",
            "distance_km": 15,
            "start_point": [lat, lon],
            ...
        },
        "suggested_route": {
            "geometry": {...},
            "distance_km": 15.2,
            "duration_minutes": 90,
            ...
        },
        "ai_explanation": "I've planned a 15km road running route...",
        "weather_considerations": {...}
    }
    """
    try:
        data = request.json
        
        if not data or "message" not in data:
            return jsonify({"error": "Missing 'message' in request"}), 400
        
        user_message = data["message"]
        location_info = data.get("location", {})
        forecast_data = data.get("forecast", [])
        
        app.logger.info(f"AI route planning request: {user_message[:100]}...")
        
        # Parse the natural language request using AI
        parsed_request = ai_service.parse_route_request(
            user_message, location_info, forecast_data
        )
        
        if parsed_request.get('error'):
            return jsonify({"error": parsed_request['error']}), 400
        
        # If we have enough information, plan the route
        suggested_route = None
        route_error = None
        if not parsed_request.get('start_point'):
            route_error = "No start point. Pick a start point on the map, then ask again."
        elif parsed_request.get('destination_error'):
            route_error = parsed_request['destination_error']
        elif not parsed_request.get('distance_km') and not parsed_request.get('end_point'):
            route_error = "Say how far to go (for example '10km') or name a destination."
        if route_error:
            app.logger.warning(f"AI route not planned: {route_error}")
        else:
            # Generate a round-trip loop or point-to-point route
            start = tuple(parsed_request['start_point'])
            distance_km = parsed_request.get('distance_km') or 10.0

            # Point-to-point: destination was geocoded (Limitation 4 fix)
            if (
                parsed_request.get('end_point')
                and not parsed_request.get('round_trip')
                and tuple(parsed_request['end_point']) != start
            ):
                end = tuple(parsed_request['end_point'])
                waypoints = []
                app.logger.info(
                    f"Generating point-to-point route: start={start}, end={end}"
                )
            else:
                # Round-trip loop — use bearing-aware waypoints (Limitations 1 + 5 fix)
                direction = (parsed_request.get('direction') or '').lower()
                bearing = _BEARING_MAP.get(direction, _random.randint(0, 359))
                waypoints = _make_loop_waypoints(start, distance_km, bearing)
                end = start
                app.logger.info(
                    f"Generating loop route: start={start}, distance={distance_km} km, "
                    f"direction='{direction}', bearing={bearing}°, waypoints={len(waypoints)}"
                )
            
            try:
                route_result = routing_service.plan_route(
                    start=start,
                    end=end,
                    activity_type=parsed_request['activity_type'],
                    waypoints=waypoints,
                    preferences=parsed_request.get('preferences', {})
                )
                
                if not route_result.get('error'):
                    suggested_route = route_result
                    app.logger.info(f"Route generated successfully: {route_result.get('distance_km', 0):.2f} km")

                    # Limitation 2 fix — scale-and-retry if actual distance is off by more than 15 %
                    if waypoints:
                        actual_km = route_result.get('distance_km', 0)
                        if actual_km > 0:
                            scale = distance_km / actual_km
                            if not (0.85 <= scale <= 1.15):
                                app.logger.info(
                                    f"Distance off by {scale:.2f}x ({actual_km:.2f} km vs target "
                                    f"{distance_km:.2f} km), retrying with scaled waypoints"
                                )
                                scaled_wps = _scale_waypoints(start, waypoints, scale)
                                retry_result = routing_service.plan_route(
                                    start=start,
                                    end=end,
                                    activity_type=parsed_request['activity_type'],
                                    waypoints=scaled_wps,
                                    preferences=parsed_request.get('preferences', {})
                                )
                                if not retry_result.get('error'):
                                    suggested_route = retry_result
                                    app.logger.info(
                                        f"Retry succeeded: {retry_result.get('distance_km', 0):.2f} km"
                                    )
                else:
                    route_error = route_result.get('error') or "Routing failed"
                    app.logger.warning(f"Route generation failed: {route_error}")
            except Exception as exc:
                route_error = redact_secrets(str(exc)) or "Routing failed"
                app.logger.error(f"Exception during route generation: {route_error}")

        if suggested_route is None and route_error:
            suggested_route = {"error": route_error}
        
        # Generate AI explanation
        explanation_prompt = f"""Based on this route request: "{user_message}"

Parsed parameters:
- Activity: {parsed_request.get('activity_type', 'N/A')}
- Distance: {parsed_request.get('distance_km', 'N/A')} km
- Round trip: {parsed_request.get('round_trip', False)}

Provide a single short sentence (10-15 words) confirming the route.
Example: "Round trip route planned for {parsed_request.get('distance_km', 'your')} km {parsed_request.get('activity_type', 'activity').replace('_', ' ')}."
Be concise, no weather details."""

        try:
            ai_explanation = ai_service.generate_response(
                explanation_prompt, location_info, forecast_data,
                context=build_chat_context(data),
            )
        except AIUnavailableError:
            # The route itself does not need the AI sentence; leave it out.
            ai_explanation = None
        
        response = {
            "parsed_request": parsed_request,
            "suggested_route": suggested_route,
            "ai_explanation": ai_explanation,
            "weather_considerations": parsed_request.get('weather_considerations', {}),
            "success": True
        }
        
        return jsonify(response), 200
        
    except AIConfigError:
        raise
    except Exception as e:
        app.logger.error(f"Error in AI route planning: {redact_secrets(str(e))}", exc_info=True)
        return jsonify({"error": f"Failed to plan route: {redact_secrets(str(e))}"}), 500


@app.route("/api/routing/elevation", methods=["POST"])
def get_elevation():
    """
    Get elevation profile for a route geometry
    
    Request body:
    {
        "geometry": {
            "type": "LineString",
            "coordinates": [[lon, lat], [lon, lat], ...]
        }
    }
    """
    try:
        data = request.get_json()
        
        if not data or 'geometry' not in data:
            return jsonify({"error": "Missing geometry field"}), 400
        
        result = routing_service.get_elevation_profile(data['geometry'])
        return jsonify(result), 200
        
    except Exception as e:
        app.logger.error(f"Error getting elevation: {redact_secrets(str(e))}")
        return jsonify({"error": "Failed to get elevation profile"}), 500


if __name__ == "__main__":
    app.run(debug=os.getenv("FLASK_DEBUG", "0").strip().lower() in ("1", "true", "yes", "on"), port=5000)

import requests
import json
import os
import re
import time
import logging

from . import ai_providers as providers
from .ai_providers import AIConfigError, provider_name
from utils.redact import redact_secrets


class AIService:
    """Generates AI answers with the provider chosen by AI_PROVIDER."""

    def __init__(self, api_url="http://localhost:11434"):
        self.api_url = api_url or os.getenv("OLLAMA_API_URL") or "http://localhost:11434"
        self.model = os.getenv(
            "OLLAMA_MODEL", "llama3.2:1b"
        )
        # llama3.2:1b (fast & good quality)
        # tinyllama:1.1b (faster),
        # deepseek-r1:1.5b (reasoning, best quality, slower)
        # also change .env file first
        self.timeout = int(os.getenv("OLLAMA_TIMEOUT", "30"))

        # Setup logging
        logging.basicConfig(level=logging.INFO)
        self.logger = logging.getLogger(__name__)
        self.logger.info(f"AI provider: {self._provider_label()}")

    # ------------------------------------------------------------------ chat

    def generate_response(self, user_message, location_info=None, forecast_data=None,
                          context=None):
        """
        Generate an AI response.

        Args:
            user_message (str): User's message/query
            location_info (dict): Current location information
            forecast_data (list): 5-day forecast with ratings
            context (dict): Optional extras from the page: local_time, sunrise,
                sunset, hourly (3-hourly forecast) and route

        Raises AIConfigError when the selected provider is not configured.
        """
        self.logger.info(f"Generating response ({self._provider_label()}) for: {user_message[:100]}...")
        ctx = self._prepare_context(location_info, forecast_data, context)
        system, user = self._build_prompt(user_message, ctx)

        try:
            text = self._call_text(system, user)
        except AIConfigError:
            raise
        except Exception as e:
            self.logger.error(f"AI call failed: {redact_secrets(e)}")
            fallback = self._try_fallback_model(system, user)
            if fallback is None:
                return self._generate_fallback_response(user_message, location_info)
            text = fallback

        return self._ensure_best_time(user_message, text, ctx)

    def _provider_label(self):
        try:
            return provider_name()
        except AIConfigError:
            return "unconfigured"

    def _try_fallback_model(self, system, user):
        """Ollama only: try OLLAMA_FALLBACK_MODEL once."""
        if provider_name() != "ollama":
            return None
        fallback_model = os.getenv("OLLAMA_FALLBACK_MODEL")
        if not fallback_model or fallback_model == self.model:
            return None
        original = self.model
        try:
            self.model = fallback_model
            return self._call_ollama_api(f"{system}\n\n{user}")
        except Exception as e:
            self.logger.error(f"Fallback model also failed: {redact_secrets(e)}")
            return None
        finally:
            self.model = original

    def _call_text(self, system, user):
        """Plain-text completion from the selected provider."""
        name = provider_name()
        if name == "ollama":
            return self._with_retries(lambda: self._call_ollama_api(f"{system}\n\n{user}"))
        return self._clean_response(
            providers.complete(system, user, json_mode=False, max_tokens=700))

    def _call_json(self, system, user):
        """JSON-only completion from the selected provider (route parsing)."""
        name = provider_name()
        if name == "ollama":
            return self._call_ollama_api_json(f"{system}\n\n{user}".strip())
        return providers.complete(system, user, json_mode=True, max_tokens=300,
                                  temperature=0.1)

    def _with_retries(self, fn, max_retries=2):
        delay = 1
        for attempt in range(max_retries + 1):
            try:
                return fn()
            except requests.RequestException:
                if attempt == max_retries:
                    raise
                time.sleep(delay)
                delay *= 2

    # --------------------------------------------------------------- context

    def _prepare_context(self, location_info, forecast_data, extra=None):
        """Collect everything the prompt needs into one dict."""
        extra = extra or {}
        ctx = {
            "location": location_info or {},
            "forecast": list(forecast_data or []),
            "forecast_available": bool(forecast_data),
            "current_conditions": {},
            "hourly": list(extra.get("hourly") or []),
            "local_time": extra.get("local_time"),
            "sunrise": extra.get("sunrise"),
            "sunset": extra.get("sunset"),
            "route": extra.get("route"),
        }
        if forecast_data:
            ctx["current_conditions"] = forecast_data[0]
        return ctx

    @staticmethod
    def _slot_label(date_str):
        """'2026-12-24T15:00:00' -> 'Thu 24 Dec 15:00'; a bare date -> 'Thu 24 Dec'."""
        from datetime import datetime
        try:
            if "T" in str(date_str):
                return datetime.fromisoformat(str(date_str)).strftime("%a %d %b %H:%M")
            return datetime.fromisoformat(str(date_str)).strftime("%a %d %b")
        except ValueError:
            return str(date_str)

    @classmethod
    def _format_entry(cls, entry):
        f = entry.get("factors", {}) or {}
        temp = (f.get("temperature") or {}).get("celsius")
        wind = (f.get("wind_speed") or {}).get("kmh")
        run = entry.get("running") or {}
        bike = entry.get("biking") or {}
        return (
            f"{cls._slot_label(entry.get('date'))}: {entry.get('weather_description', '')}, "
            f"{temp}C, wind {wind} km/h, rain chance {f.get('precipitation')}%, "
            f"humidity {f.get('humidity')}%, UV {f.get('uv_index')} (estimated); "
            f"running {run.get('rating', '--')} ({run.get('confidence', '-')}), "
            f"biking {bike.get('rating', '--')} ({bike.get('confidence', '-')})"
        )

    @staticmethod
    def _format_route(route):
        if not route:
            return None
        parts = []
        if route.get("name"):
            parts.append(str(route["name"]))
        if route.get("activity_type"):
            parts.append(str(route["activity_type"]).replace("_", " "))
        if route.get("distance_km") is not None:
            parts.append(f"{float(route['distance_km']):.1f} km")
        if route.get("duration_minutes") is not None:
            parts.append(f"about {round(float(route['duration_minutes']))} min")
        for key, label in (("elevation_gain_m", "ascent"), ("elevation_loss_m", "descent")):
            if route.get(key) is not None:
                parts.append(f"{label} {round(float(route[key]))} m")
        return ", ".join(parts) or "a route is drawn on the map"

    def _build_prompt(self, user_message, ctx):
        """Return (system, user) text for the model."""
        system = (
            "You are the assistant of RunBiX, an app that helps people plan outdoor "
            "running and biking from the weather forecast. Give concise, practical, "
            "conversational advice (clothing, safety, pacing, timing). Use only the "
            "data given below; never invent weather. UV values are estimates, say so "
            "if you mention them. When asked for the best time (or when to go), "
            "choose one time slot from the 3-hourly list (or a day from the 5-day "
            "list if there is no 3-hourly list) and name it exactly as written there."
        )
        lines = []
        loc = ctx["location"]
        if loc:
            lines.append(
                f"Location: {loc.get('lat')}, {loc.get('lon', loc.get('lng'))}; "
                f"{loc.get('region', '')} region, {loc.get('climate', '')} climate.")
        if ctx.get("local_time"):
            lines.append(f"Local time now: {ctx['local_time']}")
        if ctx.get("sunrise") or ctx.get("sunset"):
            lines.append(f"Sunrise {ctx.get('sunrise', '?')}, sunset {ctx.get('sunset', '?')} (local).")
        if ctx["hourly"]:
            lines.append("3-hourly forecast with ratings:")
            lines += [f"- {self._format_entry(e)}" for e in ctx["hourly"][:8]]
        if ctx["forecast"]:
            lines.append("5-day forecast with ratings:")
            lines += [f"- {self._format_entry(e)}" for e in ctx["forecast"][:5]]
        if not ctx["hourly"] and not ctx["forecast"]:
            lines.append("No forecast is available.")
        route = self._format_route(ctx.get("route"))
        lines.append(f"Current route: {route}" if route else "Current route: none.")
        best = self._best_slot(ctx, user_message_activity=None)
        if best:
            lines.append(f"Best-rated slot overall: {best['label']} "
                         f"({best['activity']} {best['rating']}).")
        user = "\n".join(lines) + f"\n\nUser question: {user_message}"
        return system, user

    # ------------------------------------------------------------- best time

    _BEST_TIME_RE = re.compile(
        r"\b(best|good|ideal|optimal|right)\s+time\b|\bwhen\s+(should|can|is|would|do)\b"
        r"|\bwhat\s+time\b|\bbest\s+(hour|moment|slot|day)\b", re.I)

    @classmethod
    def asks_best_time(cls, message):
        return bool(cls._BEST_TIME_RE.search(message or ""))

    def _best_slot(self, ctx, user_message_activity=None):
        """Highest-rated slot. Prefers 3-hourly daylight slots, then any 3-hourly, then days."""
        def score(e, act):
            r = (e.get(act) or {})
            return r.get("confidence") if isinstance(r.get("confidence"), (int, float)) else -1

        def pick(entries):
            acts = [user_message_activity] if user_message_activity else ["running", "biking"]
            best = None
            for e in entries:
                for act in acts:
                    s = score(e, act)
                    if s >= 0 and (best is None or s > best[0]):
                        best = (s, e, act)
            return best

        entries = ctx["hourly"] or ctx["forecast"]
        if ctx["hourly"] and ctx.get("sunrise") and ctx.get("sunset"):
            day = [e for e in ctx["hourly"]
                   if ctx["sunrise"] <= str(e.get("date", ""))[11:16] <= ctx["sunset"]]
            entries = day or ctx["hourly"]
        found = pick(entries)
        if not found:
            return None
        s, e, act = found
        return {"label": self._slot_label(e.get("date")), "activity": act,
                "rating": (e.get(act) or {}).get("rating", "--"), "entry": e}

    def _ensure_best_time(self, user_message, text, ctx):
        """When asked for the best time, make sure the reply names a forecast slot."""
        if not self.asks_best_time(user_message):
            return text
        low = user_message.lower()
        activity = ("biking" if any(w in low for w in ("bike", "biking", "cycl", "ride"))
                    else "running" if any(w in low for w in ("run", "jog")) else None)
        best = self._best_slot(ctx, activity)
        if not best:
            return text
        entries = ctx["hourly"] or ctx["forecast"]
        names_slot = False
        for e in entries:
            d = str(e.get("date", ""))
            if "T" in d:
                hh, mm = d[11:13], d[14:16]
                h12 = str(int(hh) % 12 or 12)
                pats = [f"{hh}:{mm}", f"{h12}:{mm}", f"{h12} ?(am|pm)"]
                if any(re.search(p, text, re.I) for p in pats):
                    names_slot = True
                    break
            elif self._slot_label(d) in text or d in text:
                names_slot = True
                break
        if names_slot:
            return text
        return (f"{text}\n\nBest time in the forecast: {best['label']} "
                f"({best['activity']}: {best['rating']}).")

    # ---------------------------------------------------------------- ollama

    def _call_ollama_api(self, prompt):
        """Call Ollama /api/generate for a text answer."""
        url = f"{self.api_url}/api/generate"
        data = {
            "model": self.model,
            "prompt": prompt,
            "stream": False,
            "options": {
                "temperature": 0.7,
                "top_k": 40,
                "top_p": 0.9,
                "repeat_penalty": 1.1,
                "num_ctx": 4096,  # forecast context needs more than 2048
                "num_predict": 500,
            },
        }
        result = self._post_ollama(url, data)
        if "response" in result:
            return self._clean_response(result["response"])
        raise Exception(f"Unexpected response format from Ollama API: {result}")

    def _call_ollama_api_json(self, prompt):
        """Ollama with forced JSON output (route parsing)."""
        url = f"{self.api_url}/api/generate"
        data = {
            "model": self.model,
            "prompt": prompt,
            "stream": False,
            "format": "json",
            "options": {"temperature": 0.1, "num_predict": 250},
        }
        result = self._post_ollama(url, data)
        if "response" in result:
            return result["response"]
        raise Exception(f"Unexpected response format from Ollama JSON API: {result}")

    def _post_ollama(self, url, data):
        try:
            response = requests.post(
                url, json=data,
                headers={"Content-Type": "application/json", "Accept": "application/json"},
                timeout=self.timeout)
            response.raise_for_status()
            return response.json()
        except requests.exceptions.Timeout:
            raise Exception(f"Request to Ollama API timed out after {self.timeout} seconds")
        except requests.exceptions.ConnectionError:
            raise Exception(f"Failed to connect to Ollama API at {url}. Is Ollama running?")
        except requests.exceptions.HTTPError as e:
            raise Exception(f"HTTP error when calling Ollama API: {e}")
        except ValueError:
            raise Exception("Failed to parse response from Ollama API as JSON")

    def _clean_response(self, response):
        """
        Clean up AI response by removing thinking tags and extra whitespace
        
        Args:
            response (str): Raw AI response
            
        Returns:
            str: Cleaned response
        """
        import re
        
        # Remove complete <think>...</think> tags (common in deepseek-r1 models)
        cleaned = re.sub(r'<think>.*?</think>', '', response, flags=re.DOTALL)
        
        # Remove incomplete/unclosed <think> tags and everything after them
        cleaned = re.sub(r'<think>.*$', '', cleaned, flags=re.DOTALL)
        
        # Remove any leftover closing tags
        cleaned = re.sub(r'</think>', '', cleaned)
        
        # Remove extra whitespace
        cleaned = re.sub(r'\n\s*\n+', '\n\n', cleaned)
        cleaned = cleaned.strip()
        
        # If response is empty or too short after cleaning, return a message
        if not cleaned or len(cleaned) < 20:
            return "I apologize, but I'm having trouble generating a complete response. Please try asking your question again."
        
        return cleaned

    def _generate_fallback_response(self, user_message, location_info):
        """
        Generate a fallback response when AI service is unavailable

        Args:
            user_message (str): User's message
            location_info (dict): Location information

        Returns:
            str: Fallback response
        """
        user_message_lower = user_message.lower()
        region = location_info.get("region", "") if location_info else ""

        # Generic fallback response
        fallback = "I'm sorry, I'm having trouble connecting to my knowledge base. "

        # More specific response based on query type
        if any(keyword in user_message_lower for keyword in ["run", "running", "jog"]):
            if region == "Equatorial":
                fallback += "For running in equatorial regions, early morning or evening is best to avoid heat and humidity. Stay hydrated and protect yourself from UV."
            elif region == "Mid-Latitude":
                fallback += "For running in mid-latitude regions, spring and fall offer ideal conditions. Check the forecast for the specific day you plan to run."
            elif region == "Polar":
                fallback += "Running in polar regions requires proper cold-weather gear and attention to ice conditions. Consider shorter runs in extreme conditions."
            else:
                fallback += "For running, check the forecast for your specific day and dress appropriately for the conditions."

        elif any(
            keyword in user_message_lower for keyword in ["bike", "biking", "cycling"]
        ):
            if region == "Equatorial":
                fallback += "For cycling in equatorial regions, early morning rides help avoid heat. Wind tends to be less of an issue than in other regions, but hydration is crucial."
            elif region == "Mid-Latitude":
                fallback += "Mid-latitude cycling conditions vary by season. Spring and fall are typically best, with summer requiring heat management and winter needing proper gear."
            elif region == "Polar":
                fallback += "Biking in polar regions may require specialized equipment like fat bikes or studded tires. Wind protection is essential."
            else:
                fallback += "For biking, wind and precipitation are particularly important factors to consider in the forecast."

        else:
            fallback += "Please check the weather forecast displayed for specific conditions and recommendations for your outdoor activities."

        return fallback

    def parse_route_request(self, user_message, location_info=None, forecast_data=None):
        """
        Parse natural language route request into structured route parameters
        
        Args:
            user_message (str): Natural language request like "Plan a 15km road running route from here"
            location_info (dict): Current location information with lat/lon
            forecast_data (list): Weather forecast data for route suggestions
            
        Returns:
            dict: Structured route parameters including:
                - activity_type: road_running, trail_running, road_biking, mountain_biking, gravel_biking
                - distance_km: target distance in kilometers
                - start_point: [lat, lon] or None
                - end_point: [lat, lon] or None
                - waypoints: list of [lat, lon] or None
                - preferences: dict with additional preferences
                - weather_considerations: dict with weather-based suggestions
                - error: error message if parsing failed
        """
        self.logger.info(f"Parsing route request: {user_message[:100]}...")
        
        # Create specialized prompt for route parsing (Workaround B — two-shot examples)
        prompt = f"""Extract route information from a user request and return ONLY a JSON object.

Examples:
Input: "Plan a 10km road run from here"
Output: {{"activity_type": "road_running", "distance_km": 10, "duration_minutes": null, "start_from_current": true, "round_trip": true, "destination": null, "direction": null, "elevation_preference": null, "weather_aware": false, "time_of_day": null}}

Input: "15 mile mountain bike loop heading east"
Output: {{"activity_type": "mountain_biking", "distance_km": 24.1, "duration_minutes": null, "start_from_current": true, "round_trip": true, "destination": null, "direction": "east", "elevation_preference": null, "weather_aware": false, "time_of_day": null}}

Input: "bike from here to the old town"
Output: {{"activity_type": "road_biking", "distance_km": null, "duration_minutes": null, "start_from_current": true, "round_trip": false, "destination": "old town", "direction": null, "elevation_preference": null, "weather_aware": false, "time_of_day": null}}

Rules:
- activity_type must be one of: road_running, trail_running, road_biking, mountain_biking, gravel_biking
- distance_km: number only; convert miles to km (miles × 1.60934); "10k" means 10 km
- start_from_current: true if message says "from here", "from current location", or no start is named
- round_trip: true if "loop", "round trip", "circular", or distance given without a destination
- destination: named place the user wants to reach, or null
- direction: "north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest", or null
- weather_aware: true if user mentions weather

Input: "{user_message}"
Output:"""

        try:
            # Use JSON-mode API call (Workaround A — forces valid JSON)
            response = self._call_json("Reply with a single JSON object and nothing else.", prompt)
            self.logger.info(f"Raw AI response: {response[:500]}")
            
            # Clean response and extract JSON
            import re
            import json
            
            # Try to find JSON in the response
            json_match = re.search(r'\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}', response)
            if json_match:
                self.logger.info(f"Found JSON match: {json_match.group()}")
                parsed_data = json.loads(json_match.group())
            else:
                # Try parsing entire response
                self.logger.info("No JSON match found, trying to parse entire response")
                parsed_data = json.loads(response)
            
            # Validate and enhance the parsed data
            result = self._validate_and_enhance_route_params(
                parsed_data, location_info, forecast_data
            )
            
            # Supplement with fallback keyword parser for any field the AI missed.
            # We no longer replace entirely — that would discard geocoded destinations,
            # weather data, etc. — we only fill gaps.
            if not result.get('distance_km') and not result.get('duration_minutes'):
                self.logger.info("AI did not extract distance; supplementing with fallback parser")
                fallback = self._fallback_route_parsing(user_message, location_info)
                if fallback.get('distance_km'):
                    result['distance_km'] = fallback['distance_km']
                    self.logger.info(f"Fallback extracted distance_km={fallback['distance_km']}")
                if fallback.get('activity_type') and not parsed_data.get('activity_type'):
                    result['activity_type'] = fallback['activity_type']
            self.logger.info(f"Parsed route request: {result}")
            
            return result
            
        except AIConfigError:
            raise
        except Exception as e:
            self.logger.error(f"Error parsing route request: {redact_secrets(e)}")
            self.logger.info("Falling back to keyword-based parsing")
            result = self._fallback_route_parsing(user_message, location_info)
            self.logger.info(f"Fallback parsing result: {result}")
            return result
    
    def _validate_and_enhance_route_params(self, parsed_data, location_info, forecast_data):
        """
        Validate and enhance parsed route parameters with weather and location data
        """
        # Clean activity_type if AI returned example string literally
        activity_type = parsed_data.get('activity_type', 'road_running')
        if isinstance(activity_type, str) and ('one of:' in activity_type or 'options:' in activity_type):
            # AI returned example format instead of actual value
            activity_type = 'road_running'
        
        result = {
            'activity_type': activity_type,
            'distance_km': parsed_data.get('distance_km'),
            'duration_minutes': parsed_data.get('duration_minutes'),
            'start_point': None,
            'end_point': None,
            'waypoints': [],
            'preferences': {},
            'weather_considerations': {},
            'round_trip': parsed_data.get('round_trip', False),
            'destination': parsed_data.get('destination')
        }
        
        # Validate activity type
        valid_activities = ['road_running', 'trail_running', 'road_biking', 'mountain_biking', 'gravel_biking']
        if result['activity_type'] not in valid_activities:
            result['activity_type'] = 'road_running'
        
        # Set start point from current location if explicitly requested,
        # OR implicitly when location_info is available and no named start was given.
        if location_info and location_info.get('lat') and location_info.get('lon'):
            if parsed_data.get('start_from_current') or not result['start_point']:
                result['start_point'] = [location_info.get('lat'), location_info.get('lon')]
            # For round trips, end point is the same as start point
            if result['round_trip'] and not result['end_point']:
                result['end_point'] = result['start_point']

        # Limitation 4 fix — geocode named destination when present
        if parsed_data.get('destination') and location_info:
            try:
                from .map_service import MapService
                map_svc = MapService()
                geo_results = map_svc.geocode(parsed_data['destination'])
                if not geo_results:
                    result['destination_error'] = (
                        f"Could not find the destination '{parsed_data['destination']}'.")
                if geo_results:
                    dest_lat = geo_results[0].get('lat')
                    dest_lon = geo_results[0].get('lon')
                    if dest_lat is not None and dest_lon is not None:
                        result['end_point'] = [dest_lat, dest_lon]
                        result['round_trip'] = False  # point-to-point, not a loop
                        self.logger.info(
                            f"Geocoded destination '{parsed_data['destination']}' "
                            f"to ({dest_lat}, {dest_lon})"
                        )
            except Exception as geo_err:
                self.logger.warning(f"Destination geocoding failed: {geo_err}")
                result['destination_error'] = (
                    f"Could not look up the destination '{parsed_data['destination']}'.")

        # Add elevation preference
        if parsed_data.get('elevation_preference'):
            result['preferences']['elevation'] = parsed_data['elevation_preference']

        # Always populate weather_considerations when forecast data is available
        if forecast_data and len(forecast_data) > 0:
            current = forecast_data[0]
            precip = current.get('precipitation', {}).get('probability', 0) or 0
            temp   = current.get('temperature', {}).get('value', 20) or 20

            result['weather_considerations'] = {
                'temperature_c': temp,
                'conditions': current.get('description'),
                'wind_speed_kmh': current.get('wind', {}).get('speed'),
                'precipitation_chance': precip,
                'running_rating': current.get('running', {}).get('rating'),
                'biking_rating': current.get('biking', {}).get('rating'),
                'suggestions': self._get_weather_route_suggestions(current, result['activity_type'])
            }

            # Limitation 6 fix — map weather conditions to ORS avoid_features + activity downgrade
            avoid = list(result['preferences'].get('avoid_features', []))

            # High precipitation: downgrade trail to road and avoid unpaved surfaces
            if precip > 60 and result['activity_type'] == 'trail_running':
                result['activity_type'] = 'road_running'
                result['weather_considerations']['activity_downgraded'] = (
                    'Trail running downgraded to road running due to high precipitation chance'
                )
                self.logger.info('Activity downgraded: trail_running → road_running (precip > 60%)')

            # Very hot: avoid highways (keep to shaded streets)
            if temp > 32 and 'highways' not in avoid:
                avoid.append('highways')

            if avoid:
                result['preferences']['avoid_features'] = avoid

            # Set time of day preference based on weather
            if parsed_data.get('time_of_day'):
                result['preferences']['time_of_day'] = parsed_data['time_of_day']
            elif temp > 30:
                result['preferences']['time_of_day'] = 'morning'

        return result
    
    def _get_weather_route_suggestions(self, weather_data, activity_type):
        """Generate weather-specific route suggestions"""
        suggestions = []
        
        temp = weather_data.get('temperature', {}).get('value', 20)
        wind = weather_data.get('wind', {}).get('speed', 0)
        precip = weather_data.get('precipitation', {}).get('probability', 0)
        
        # Temperature suggestions
        if temp > 30:
            suggestions.append("Consider shaded routes or trails due to high temperature")
            suggestions.append("Plan for early morning or evening")
        elif temp < 5:
            suggestions.append("Choose routes with wind protection")
            if 'biking' in activity_type:
                suggestions.append("Avoid routes with steep descents (wind chill)")
        
        # Wind suggestions
        if wind > 20 and 'biking' in activity_type:
            suggestions.append("Plan route to have tailwind on return leg")
            suggestions.append("Avoid exposed areas and ridgelines")
        
        # Precipitation suggestions
        if precip > 50:
            if 'trail' in activity_type:
                suggestions.append("Trail conditions may be muddy - consider paved alternatives")
            suggestions.append("Choose routes with good drainage")
        
        # Activity-specific
        if 'running' in activity_type and temp > 25:
            suggestions.append("Stay near water fountains or bring hydration")
        
        return suggestions
    
    def _fallback_route_parsing(self, user_message, location_info):
        """
        Simple fallback parsing using keyword matching when AI parsing fails
        """
        import re
        
        message_lower = user_message.lower()
        
        result = {
            'activity_type': 'road_running',
            'distance_km': None,
            'start_point': None,
            'end_point': None,
            'round_trip': False,
            'preferences': {},
            'weather_considerations': {},
            'error': None
        }
        
        # Detect activity type
        if any(word in message_lower for word in ['road run', 'road running']):
            result['activity_type'] = 'road_running'
        elif any(word in message_lower for word in ['trail run', 'trail running', 'hiking']):
            result['activity_type'] = 'trail_running'
        elif any(word in message_lower for word in ['mountain bike', 'mountain biking', 'mtb']):
            result['activity_type'] = 'mountain_biking'
        elif any(word in message_lower for word in ['gravel bike', 'gravel biking']):
            result['activity_type'] = 'gravel_biking'
        elif any(word in message_lower for word in ['bike', 'biking', 'cycling', 'cycle', 'ride']):
            result['activity_type'] = 'road_biking'
        elif any(word in message_lower for word in ['run', 'running', 'jog']):
            result['activity_type'] = 'road_running'
        
        # Extract distance - prioritize full units, then shorthand
        # Try full unit names first (km, kilometer, mile, etc.)
        km_match = re.search(r'(\d+(?:\.\d+)?)\s*(?:km|kilometer|kilometre)(?:\s|$)', message_lower)
        if km_match:
            result['distance_km'] = float(km_match.group(1))
        else:
            mile_match = re.search(r'(\d+(?:\.\d+)?)\s*(?:mi|mile|miles)(?:\s|$)', message_lower)
            if mile_match:
                result['distance_km'] = float(mile_match.group(1)) * 1.60934
            else:
                # Shorthand: 10k or 10m (less reliable, disabled for now)
                # number_match = re.search(r'(\d+(?:\.\d+)?)\s*[km](?:\s|$)', message_lower)
                # if number_match:
                #     result['distance_km'] = float(number_match.group(1))
                pass
        
        # Check for round trip
        if any(word in message_lower for word in ['loop', 'round trip', 'back', 'return', 'circular']):
            result['round_trip'] = True
        
        # Use current location as start if explicitly requested OR as default
        # (user is always at a map position, so we never need to ask where to start)
        if location_info and location_info.get('lat') and location_info.get('lon'):
            explicit = any(phrase in message_lower for phrase in
                            ['from here', 'from current', 'from my location', 'starting here'])
            if explicit or not result.get('start_point'):
                result['start_point'] = [location_info['lat'], location_info['lon']]

        # Assume round trip when we have a distance and start but no named destination
        if result.get('start_point') and result.get('distance_km') and not result.get('destination'):
            result['round_trip'] = True
            result['end_point'] = result['start_point']
        
        return result


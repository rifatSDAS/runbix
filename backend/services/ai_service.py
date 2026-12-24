import requests
import json
import os
import time
import logging


class AIService:
    """Service for generating AI responses using Ollama"""

    def __init__(self, api_url="http://localhost:11434"):
        self.api_url = api_url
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
        self.logger.info(
            f"Initializing AI Service with Ollama at {api_url}, model: {self.model}"
        )

    def generate_response(self, user_message, location_info=None, forecast_data=None):
        """
        Generate an AI response based on user message and context

        Args:
            user_message (str): User's message/query
            location_info (dict): Current location information
            forecast_data (list): Weather forecast data

        Returns:
            str: AI generated response
        """
        self.logger.info(f"Generating response for message: {user_message[:100]}...")
        self.logger.debug(f"Location info: {location_info}")
        self.logger.debug(f"Forecast data available: {bool(forecast_data)}")
        
        # Create context for the AI
        context = self._prepare_context(location_info, forecast_data)

        # Create prompt
        prompt = self._create_prompt(user_message, context)

        try:
            # Call Ollama API with retries
            max_retries = 2
            retry_delay = 1  # seconds

            for attempt in range(max_retries + 1):
                try:
                    self.logger.info(
                        f"Attempting to call Ollama API (attempt {attempt + 1}/{max_retries + 1})"
                    )
                    response = self._call_ollama_api(prompt)
                    self.logger.info("Successfully generated AI response")
                    return response
                except requests.RequestException as e:
                    if attempt < max_retries:
                        self.logger.warning(
                            f"Request failed: {str(e)}. Retrying in {retry_delay} seconds..."
                        )
                        time.sleep(retry_delay)
                        retry_delay *= 2  # Exponential backoff
                    else:
                        raise  # Re-raise the last exception if we've exhausted retries

        except Exception as e:
            self.logger.error(f"Error calling Ollama API: {str(e)}")
            self.logger.error(f"API URL: {self.api_url}")
            self.logger.error(f"Model: {self.model}")
            self.logger.error(f"Exception type: {type(e).__name__}")

            # Try with different model if specified
            fallback_model = os.getenv("OLLAMA_FALLBACK_MODEL")
            if fallback_model and fallback_model != self.model:
                try:
                    self.logger.info(
                        f"Attempting with fallback model: {fallback_model}"
                    )
                    old_model = self.model
                    self.model = fallback_model
                    response = self._call_ollama_api(prompt)
                    self.model = old_model  # Restore original model
                    return response
                except Exception as fallback_error:
                    self.logger.error(
                        f"Fallback model also failed: {str(fallback_error)}"
                    )

            # If all attempts fail, return the fallback response
            self.logger.warning("Using fallback response")
            return self._generate_fallback_response(user_message, location_info)

    def _prepare_context(self, location_info, forecast_data):
        """
        Prepare context information for the AI

        Args:
            location_info (dict): Location information
            forecast_data (list): Weather forecast data

        Returns:
            dict: Formatted context information
        """
        context = {
            "location": location_info or {},
            "forecast_available": bool(forecast_data),
            "current_conditions": {},
        }

        # Add first day forecast as current conditions if available
        if forecast_data and len(forecast_data) > 0:
            context["current_conditions"] = forecast_data[0]

            # Add assessment of conditions
            if "running" in forecast_data[0] and "biking" in forecast_data[0]:
                context["activity_assessment"] = {
                    "running": forecast_data[0]["running"],
                    "biking": forecast_data[0]["biking"],
                }

        return context

    def _create_prompt(self, user_message, context):
        """
        Create a prompt for the AI model

        Args:
            user_message (str): User's message
            context (dict): Context information

        Returns:
            str: Formatted prompt
        """
        # Start with system instructions
        prompt = """You are an intelligent assistant for a running and biking weather app called RunBiX. 
Your purpose is to help users plan their outdoor running and biking activities based on weather conditions.

Please provide helpful, concise advice about running and biking based on the weather forecast and location information.
Focus on practical tips related to:
- Best times for outdoor activities
- Appropriate clothing and gear
- Safety considerations
- Performance expectations in current conditions

Keep responses conversational, positive, and specific to the location and forecast provided.
"""

        # Add context information if available
        if context["location"]:
            region = context["location"].get("region", "")
            climate = context["location"].get("climate", "")
            prompt += f"\nCurrent location: {region} region with {climate} climate."

        if context["forecast_available"]:
            conditions = context["current_conditions"]
            temp_c = (
                conditions.get("factors", {}).get("temperature", {}).get("celsius", "")
            )
            desc = conditions.get("weather_description", "")

            prompt += f"\nCurrent weather: {temp_c}°C, {desc}."

            if "activity_assessment" in context:
                run_rating = context["activity_assessment"]["running"]["rating"]
                bike_rating = context["activity_assessment"]["biking"]["rating"]
                prompt += f"\nConditions are rated {run_rating} for running and {bike_rating} for biking."

        # Add the user's question
        prompt += f"\n\nUser question: {user_message}\n\nYour response:"

        return prompt

    def _call_ollama_api(self, prompt):
        """
        Call the Ollama API to generate a response

        Args:
            prompt (str): The formatted prompt

        Returns:
            str: Generated response
        """
        url = f"{self.api_url}/api/generate"

        data = {
            "model": self.model,
            "prompt": prompt,
            "stream": False,
            "options": {
                "temperature": 0.7,  # Moderate temperature
                "top_k": 40,  # Standard value
                "top_p": 0.9,  # Standard nucleus sampling
                "repeat_penalty": 1.1,  # Prevent repetition
                "num_ctx": 2048,  # Reduced context for faster inference
                "num_predict": 500,  # Increased for complete responses
            },
        }

        headers = {"Content-Type": "application/json", "Accept": "application/json"}

        self.logger.info(f"Sending request to Ollama: {url} with model {self.model}")
        self.logger.debug(f"Prompt length: {len(prompt)} characters")

        try:
            response = requests.post(
                url, json=data, headers=headers, timeout=self.timeout
            )
            response.raise_for_status()
            result = response.json()

            # Extract the generated text
            if "response" in result:
                raw_response = result["response"]
                # Clean up deepseek-r1 thinking tags if present
                cleaned_response = self._clean_response(raw_response)
                self.logger.info(f"Generated response length: {len(cleaned_response)} characters")
                return cleaned_response
            else:
                raise Exception(f"Unexpected response format from Ollama API: {result}")
        except requests.exceptions.Timeout:
            self.logger.error(f"Request to Ollama API timed out after {self.timeout} seconds")
            raise Exception(
                f"Request to Ollama API timed out after {self.timeout} seconds"
            )
        except requests.exceptions.ConnectionError as e:
            self.logger.error(f"Failed to connect to Ollama API at {url}: {str(e)}")
            raise Exception(
                f"Failed to connect to Ollama API at {url}. Is Ollama running?"
            )
        except requests.exceptions.HTTPError as e:
            self.logger.error(f"HTTP error when calling Ollama API: {str(e)}")
            self.logger.error(f"Response content: {response.text[:500]}")
            raise Exception(f"HTTP error when calling Ollama API: {str(e)}")
        except json.JSONDecodeError as e:
            self.logger.error(f"Failed to parse JSON: {str(e)}")
            self.logger.error(f"Response text: {response.text[:200]}")
            raise Exception(
                f"Failed to parse response from Ollama API as JSON: {response.text[:100]}"
            )
        except Exception as e:
            self.logger.error(f"Unexpected error in _call_ollama_api: {str(e)}")
            raise

    def _call_ollama_api_json(self, prompt):
        """
        Call Ollama API with forced JSON output mode.
        Use for structured data extraction only (e.g. route parsing).
        Lower temperature for deterministic output; num_predict capped to keep
        the response tight so the model doesn't wander outside the JSON block.
        """
        url = f"{self.api_url}/api/generate"
        data = {
            "model": self.model,
            "prompt": prompt,
            "stream": False,
            "format": "json",  # forces valid JSON output (Workaround A)
            "options": {
                "temperature": 0.1,
                "num_predict": 250,
            },
        }
        headers = {"Content-Type": "application/json", "Accept": "application/json"}
        self.logger.info(f"Sending JSON-mode request to Ollama: {url} model={self.model}")
        try:
            response = requests.post(url, json=data, headers=headers, timeout=self.timeout)
            response.raise_for_status()
            result = response.json()
            if "response" in result:
                return result["response"]
            raise Exception(f"Unexpected response format from Ollama JSON API: {result}")
        except requests.exceptions.Timeout:
            raise Exception(f"Request to Ollama API timed out after {self.timeout} seconds")
        except requests.exceptions.ConnectionError as e:
            raise Exception(f"Failed to connect to Ollama API at {url}. Is Ollama running?")
        except requests.exceptions.HTTPError as e:
            raise Exception(f"HTTP error when calling Ollama JSON API: {str(e)}")
        except json.JSONDecodeError as e:
            raise Exception(f"Failed to parse JSON-mode response from Ollama: {response.text[:100]}")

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
            response = self._call_ollama_api_json(prompt)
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
            
        except Exception as e:
            self.logger.error(f"Error parsing route request: {str(e)}")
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


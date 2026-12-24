import requests
import json
from datetime import datetime, timedelta, timezone
from utils.redact import redact_secrets


class WeatherServiceError(RuntimeError):
    """Upstream weather error with secrets already removed from the message."""


def local_datetime(timestamp, offset_seconds=0):
    """Naive datetime in the location's own time.

    OpenWeatherMap gives UTC timestamps plus the location's UTC offset in
    seconds (city.timezone for forecasts, timezone for current weather). Using
    the server's time zone instead would group days, pick "midday" and choose
    the UV month by the wrong clock.
    """
    try:
        offset = int(offset_seconds or 0)
    except (TypeError, ValueError):
        offset = 0
    return datetime.fromtimestamp(timestamp, timezone.utc).replace(tzinfo=None) + timedelta(seconds=offset)


# OpenWeather condition groups that mean precipitation is falling right now.
PRECIPITATING_CONDITIONS = {"Thunderstorm", "Drizzle", "Rain", "Snow"}


def current_precipitation(weather_entries):
    """100 when OpenWeather reports precipitation now, else 0 (no forecast pop exists)."""
    for entry in weather_entries or []:
        if entry.get("main") in PRECIPITATING_CONDITIONS:
            return 100
    return 0


class WeatherService:
    """Service for fetching weather data from OpenWeatherMap API"""

    def __init__(self, api_key):
        self.api_key = api_key
        self.base_url = "https://api.openweathermap.org/data/2.5"

    def _get(self, endpoint, params):
        """GET an OpenWeather endpoint. Errors never contain the appid."""
        try:
            response = requests.get(
                f"{self.base_url}/{endpoint}",
                params={**params, "appid": self.api_key},
                timeout=15,
            )
            response.raise_for_status()
            return response.json()
        except requests.RequestException as e:
            # requests puts the full URL (with appid) in its messages; mask it
            # and drop the original exception chain.
            raise WeatherServiceError(redact_secrets(e)) from None

    def get_current_weather(self, lat, lon):
        """
        Get current weather for a specific location

        Args:
            lat (float): Latitude
            lon (float): Longitude

        Returns:
            dict: Current weather data
        """
        data = self._get(
            "weather", {"lat": lat, "lon": lon, "units": "metric"}
        )

        # Format the response
        weather_data = {
            "temperature": {
                "celsius": round(data["main"]["temp"], 1),
                "fahrenheit": round((data["main"]["temp"] * 9 / 5) + 32, 1),
            },
            "weather": {
                "description": data["weather"][0]["description"],
                "icon": data["weather"][0]["icon"],
            },
            "wind_speed": {
                "kmh": round(data["wind"]["speed"] * 3.6, 1),  # Convert m/s to km/h
                "mph": round(data["wind"]["speed"] * 2.237, 1),  # Convert m/s to mph
            },
            "humidity": data["main"]["humidity"],
            "pressure": data["main"]["pressure"],
            "visibility": data["visibility"],
            "sunrise": data["sys"]["sunrise"],
            "sunset": data["sys"]["sunset"],
            "timezone": data["timezone"],
            "precipitation": current_precipitation(data["weather"]),
        }

        # Raw inputs for the UV/pollen estimators (same ones the forecast uses)
        try:
            item = {
                "dt": data["dt"],
                "clouds": {"all": data.get("clouds", {}).get("all", 0)},
                "weather": data["weather"],
                "main": data["main"],
            }
            weather_data["uv_index"] = self._estimate_uv_index(
                float(item["clouds"]["all"]), float(lat),
                local_datetime(item["dt"], data.get("timezone", 0)),
                is_night=not (data["sys"]["sunrise"] <= data["dt"] <= data["sys"]["sunset"]),
            )
            weather_data["pollen"] = self._estimate_pollen(item, weather_data["precipitation"])
        except Exception:
            pass

        return weather_data

    def get_forecast(self, lat, lon):
        """
        Get 5-day forecast for a specific location

        Args:
            lat (float): Latitude
            lon (float): Longitude

        Returns:
            list: Daily forecast data (5 days)
        """
        data = self._get(
            "forecast", {"lat": lat, "lon": lon, "units": "metric"}
        )

        # Process the 3-hour forecast data into daily forecasts
        daily_forecasts = self._process_forecast_data(data, lat)

        # Ensure we return exactly 5 days
        return daily_forecasts[:5]

    def _process_forecast_data(self, data, lat=0.0):
        """
        Process raw 3-hour forecast data into daily forecasts

        Args:
            data (dict): Raw forecast data from API

        Returns:
            list: Processed daily forecast data
        """
        # # Group by day
        # days_data = {}

        # for item in data["list"]:
        #     dt = datetime.fromtimestamp(item["dt"])
        #     date_key = dt.strftime("%Y-%m-%d")

        #     if date_key not in days_data:
        #         days_data[date_key] = []

        #     days_data[date_key].append(item)

        # # Process each day's data
        # processed_days = []

        # # Sort dates to ensure chronological order
        # sorted_dates = sorted(days_data.keys())

        # for date_key in sorted_dates:
        #     items = days_data[date_key]

        #     # Find the mid-day entry (around 12-15 hours)
        #     mid_day_item = next(
        #         (
        #             item
        #             for item in items
        #             if 12 <= datetime.fromtimestamp(item["dt"]).hour <= 15
        #         ),
        #         items[0],  # Fallback to first item if no midday found
        #     )

        #     # Get weather information from the mid-day entry
        #     temp_c = mid_day_item["main"]["temp"]
        #     temp_f = (temp_c * 9 / 5) + 32

        #     # Calculate precipitation probability as max of the day
        #     precip_prob = max(item.get("pop", 0) for item in items) * 100

        #     # Get average wind speed for the day
        #     avg_wind_speed = sum(item["wind"]["speed"] for item in items) / len(items)
        #     wind_kmh = avg_wind_speed * 3.6  # Convert to km/h
        #     wind_mph = avg_wind_speed * 2.237  # Convert to mph

        #     # Get average humidity
        #     avg_humidity = sum(item["main"]["humidity"] for item in items) / len(items)

        #     # Estimate UV index (not directly available in the standard API)
        #     # We approximate it based on cloud cover and time of day
        #     cloud_cover = mid_day_item["clouds"]["all"]
        #     uv_index = self._estimate_uv_index(
        #         cloud_cover, float(data), datetime.fromtimestamp(mid_day_item["dt"])
        #     )

        # Group by day
        days_data = {}

        tz_offset = (data.get("city") or {}).get("timezone", 0)

        for item in data["list"]:
            dt = local_datetime(item["dt"], tz_offset)
            date_key = dt.strftime("%Y-%m-%d")

            if date_key not in days_data:
                days_data[date_key] = []

            days_data[date_key].append(item)

        # Process each day's data
        processed_days = []

        for date_key, items in days_data.items():
            # Find the mid-day entry (around 12-15 hours)
            mid_day_item = next(
                (
                    item
                    for item in items
                    if 12 <= local_datetime(item["dt"], tz_offset).hour <= 15
                ),
                items[0],  # Fallback to first item if no midday found
            )

            # Get weather information from the mid-day entry
            temp_c = mid_day_item["main"]["temp"]
            temp_f = (temp_c * 9 / 5) + 32

            # Calculate precipitation probability as max of the day
            precip_prob = max(item.get("pop", 0) for item in items) * 100

            # Get average wind speed for the day
            avg_wind_speed = sum(item["wind"]["speed"] for item in items) / len(items)
            wind_kmh = avg_wind_speed * 3.6  # Convert to km/h
            wind_mph = avg_wind_speed * 2.237  # Convert to mph

            # Get average humidity
            avg_humidity = sum(item["main"]["humidity"] for item in items) / len(items)

            # Estimate UV index
            cloud_cover = mid_day_item["clouds"]["all"]

            # Fix for the float error - ensure we're passing a number, not a dict
            try:
                # Make sure we have a valid float for latitude
                lat_val = float(lat)
                uv_index = self._estimate_uv_index(
                    float(cloud_cover), lat_val, local_datetime(mid_day_item["dt"], tz_offset),
                    is_night=mid_day_item.get("sys", {}).get("pod") == "n",
                )
            except Exception as e:
                # Fallback to default value in case of errors
                print(f"Error estimating UV index: {redact_secrets(e)}")
                uv_index = 5.0

            # Estimate pollen count (not available in standard API)
            # Deterministic: equal input gives equal output
            pollen = self._estimate_pollen(mid_day_item, precip_prob)

            # Create the day's forecast
            day_forecast = {
                "date": date_key,
                "weather_description": mid_day_item["weather"][0]["description"],
                "weather_icon": mid_day_item["weather"][0]["icon"],
                "factors": {
                    "temperature": {
                        "celsius": round(temp_c, 1),
                        "fahrenheit": round(temp_f, 1),
                    },
                    "precipitation": round(precip_prob),
                    "wind_speed": {
                        "kmh": round(wind_kmh, 1),
                        "mph": round(wind_mph, 1),
                    },
                    "humidity": round(avg_humidity),
                    "uv_index": uv_index,
                    "pollen": pollen,
                },
                # UV and pollen are modelled, not measured
                "estimated_fields": ["uv_index", "pollen"],
            }

            processed_days.append(day_forecast)

        # Limit to 5 days
        return processed_days[:5]

    # def _estimate_uv_index(self, cloud_cover, lat, dt):
    #     """
    #     Estimate UV index based on cloud cover and location

    #     Args:
    #         cloud_cover (float): Cloud cover percentage
    #         lat (float): Latitude
    #         dt (datetime): Date and time

    #     Returns:
    #         float: Estimated UV index
    #     """
    #     # Base UV index based on latitude (equator has highest)
    #     base_uv = 10 - abs(lat) / 10

    #     # Adjust for cloud cover
    #     cloud_factor = (100 - cloud_cover) / 100

    #     # Adjust for season (northern/southern hemisphere)
    #     month = dt.month
    #     if (lat > 0 and (month >= 5 and month <= 8)) or (
    #         lat < 0 and (month >= 11 or month <= 2)
    #     ):
    #         # Summer in respective hemisphere
    #         season_factor = 1.3
    #     else:
    #         # Winter or other seasons
    #         season_factor = 0.7

    #     # Calculate estimated UV index
    #     uv_index = base_uv * cloud_factor * season_factor

    #     # Ensure it's within valid range (0-11)
    #     uv_index = max(0, min(11, uv_index))

    #     return round(uv_index, 1)

    def _estimate_uv_index(self, cloud_cover, lat, dt, is_night=False):
        """
        Estimate UV index based on cloud cover and location

        Args:
            cloud_cover (float): Cloud cover percentage
            lat (float): Latitude
            dt (datetime): Date and time
            is_night (bool): True when the sun is down at the location

        Returns:
            float: Estimated UV index (0 at night)
        """
        if is_night:
            return 0.0

        # Ensure lat is a float
        try:
            lat_float = float(lat)
        except (TypeError, ValueError):
            # Default to a middle latitude if conversion fails
            lat_float = 30.0

        # Base UV index based on latitude (equator has highest)
        base_uv = 10 - abs(lat_float) / 10

        # Ensure cloud_cover is a float
        try:
            cloud_cover_float = float(cloud_cover)
        except (TypeError, ValueError):
            # Default to moderate cloud cover if conversion fails
            cloud_cover_float = 50.0

        # Adjust for cloud cover
        cloud_factor = (100 - cloud_cover_float) / 100

        # Adjust for season (northern/southern hemisphere)
        month = dt.month
        if (lat_float > 0 and (month >= 5 and month <= 8)) or (lat_float < 0 and (month >= 11 or month <= 2)):
            # Summer in respective hemisphere
            season_factor = 1.3
        else:
            # Winter or other seasons
            season_factor = 0.7

        # Calculate estimated UV index
        uv_index = base_uv * cloud_factor * season_factor

        # Ensure it's within valid range (0-11)
        uv_index = max(0, min(11, uv_index))

        return round(uv_index, 1)

    def _estimate_pollen(self, weather_item, precip_prob):
        """
        Estimate pollen count based on weather conditions

        Args:
            weather_item (dict): Weather data
            precip_prob (float): Precipitation probability

        Returns:
            int: Estimated pollen count
        """
        # Base pollen count
        base_pollen = 80

        # Adjust for precipitation - rain reduces pollen
        precip_factor = 1 - (precip_prob / 100) * 0.7

        # Adjust for weather conditions
        weather_main = weather_item["weather"][0]["main"].lower()
        weather_factor = 1.0

        if "rain" in weather_main or "shower" in weather_main:
            weather_factor = 0.3
        elif "clear" in weather_main:
            weather_factor = 1.2
        elif "cloud" in weather_main:
            weather_factor = 0.9

        # Adjust for humidity - high humidity can increase pollen
        humidity = weather_item["main"]["humidity"]
        humidity_factor = 1.0
        if humidity > 70:
            humidity_factor = 1.2
        elif humidity < 40:
            humidity_factor = 0.8

        # Calculate estimated pollen count
        pollen = base_pollen * precip_factor * weather_factor * humidity_factor

        return round(pollen)

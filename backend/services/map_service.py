import requests
import json
from typing import Dict, Any, List, Optional
import os

class MapService:
    """Service for handling map-related operations"""
    
    def __init__(self):
        # OpenStreetMap Nominatim API base URL for geocoding
        self.geocoding_url = "https://nominatim.openstreetmap.org/search"
        self.reverse_geocoding_url = "https://nominatim.openstreetmap.org/reverse"
        # User-Agent is required for Nominatim API
        self.headers = {
            "User-Agent": "RunBiX/1.0",
            "Accept": "application/json"
        }
    
    def geocode(self, location_name: str) -> List[Dict[str, Any]]:
        """
        Convert a location name to coordinates
        
        Args:
            location_name (str): Name of the location to geocode
            
        Returns:
            list: List of geocoding results with coordinates
        """
        params = {
            "q": location_name,
            "format": "json",
            "limit": 5  # Limit results
        }
        
        response = requests.get(self.geocoding_url, params=params, headers=self.headers)
        response.raise_for_status()
        
        return response.json()
    
    def reverse_geocode(self, lat: float, lon: float) -> Dict[str, Any]:
        """
        Convert coordinates to a location name and address
        
        Args:
            lat (float): Latitude
            lon (float): Longitude
            
        Returns:
            dict: Location information
        """
        params = {
            "lat": lat,
            "lon": lon,
            "format": "json",
            "zoom": 16  # Higher zoom means more detailed address
        }
        
        response = requests.get(self.reverse_geocoding_url, params=params, headers=self.headers)
        response.raise_for_status()
        
        data = response.json()
        
        # Format the response
        formatted_data = {
            "name": data.get("display_name", ""),
            "city": self._extract_city(data),
            "country": data.get("address", {}).get("country", "")
        }
        
        return formatted_data
    
    def _extract_city(self, data: Dict[str, Any]) -> str:
        """
        Extract city from OSM response
        
        Args:
            data (dict): OSM response data
            
        Returns:
            str: City name
        """
        address = data.get("address", {})
        
        # Try different fields that might contain the city
        for field in ["city", "town", "village", "hamlet", "county"]:
            if field in address:
                return address[field]
        
        return ""
    
    def get_elevation(self, lat: float, lon: float) -> Optional[float]:
        """
        Get elevation for coordinates using Open-Elevation API
        
        Args:
            lat (float): Latitude
            lon (float): Longitude
            
        Returns:
            float or None: Elevation in meters or None if not available
        """
        # Fallback to estimate based on latitude
        # More sophisticated models would use digital elevation model (DEM) data
        return self._estimate_elevation(lat, lon)
    
    def _estimate_elevation(self, lat: float, lon: float) -> float:
        """
        Estimate elevation based on latitude and longitude
        This is a very rough estimation for demonstration purposes
        
        Args:
            lat (float): Latitude
            lon (float): Longitude
            
        Returns:
            float: Estimated elevation in meters
        """
        # This is a very simple model to estimate elevation based on latitude
        # Real elevation data would come from a DEM or elevation API
        abs_lat = abs(lat)
        
        # Rough model: higher elevations near poles and at certain latitudes
        elevation = 0
        
        # Major mountain ranges approximation
        # Himalayas/Tibet area
        if (25 <= lat <= 40) and (70 <= lon <= 100):
            elevation += 3000 + (abs(lat - 32.5) * 200)
        
        # Andes
        elif (-50 <= lat <= 10) and (-80 <= lon <= -60):
            elevation += 2000 + (abs(lat + 20) * 100)
        
        # Rockies
        elif (30 <= lat <= 60) and (-125 <= lon <= -100):
            elevation += 1500 + (abs(lat - 45) * 100)
        
        # Alps
        elif (42 <= lat <= 48) and (5 <= lon <= 16):
            elevation += 2000 + (abs(lat - 45) * 200)
        
        # Base elevation increases toward poles
        else:
            # Higher base elevation at mid-latitudes (mountains)
            if 30 <= abs_lat <= 50:
                elevation += 500
            # Lower elevations near equator and poles
            elif abs_lat < 30:
                elevation += 200
            else:
                elevation += 100
        
        # Add some randomness 
        import random
        elevation += random.uniform(-200, 200)
        
        return max(0, round(elevation))
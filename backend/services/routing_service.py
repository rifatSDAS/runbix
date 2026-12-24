"""
Routing Service for RunBiX
Handles route planning and optimization for running/biking activities
"""

import os
import json
import logging
import requests
from typing import Dict, List, Optional, Tuple
from datetime import datetime, timedelta

from utils.env import load_env

load_env()

logger = logging.getLogger(__name__)

# Load routing config
CONFIG_PATH = os.path.join(os.path.dirname(__file__), '../../data/routing_config.json')
with open(CONFIG_PATH, 'r') as f:
    ROUTING_CONFIG = json.load(f)

class RateLimiter:
    """Simple rate limiter for API calls"""
    def __init__(self, daily_limit: int):
        self.daily_limit = daily_limit
        self.requests_today = 0
        self.last_reset = datetime.now().date()
    
    def can_make_request(self) -> bool:
        """Check if we can make another request"""
        today = datetime.now().date()
        if today > self.last_reset:
            self.requests_today = 0
            self.last_reset = today
        return self.requests_today < self.daily_limit
    
    def record_request(self):
        """Record a successful request"""
        self.requests_today += 1

# Initialize rate limiter
ors_limiter = RateLimiter(ROUTING_CONFIG['api_config']['openrouteservice']['daily_limit'])

class RoutingService:
    def __init__(self):
        self.ors_base_url = ROUTING_CONFIG['api_config']['openrouteservice']['base_url']
        self.ors_optimization_url = ROUTING_CONFIG['api_config']['openrouteservice'].get(
            'optimization_url', 'https://api.heigit.org/vroom/v0')
        self.profiles = ROUTING_CONFIG['profiles']
        self.constraints = ROUTING_CONFIG['constraints']
        self.cache = {}  # Simple in-memory cache
    
    @property
    def ors_api_key(self):
        # Read on use, so the value never depends on import order.
        return os.getenv('OPENROUTE_API_KEY')

    def plan_route(self, 
                   start: Tuple[float, float],
                   end: Tuple[float, float],
                   activity_type: str,
                   waypoints: Optional[List[Tuple[float, float]]] = None,
                   preferences: Optional[Dict] = None) -> Dict:
        """
        Plan a route between start and end points using OpenRouteService
        
        Args:
            start: (lat, lon) tuple for start point
            end: (lat, lon) tuple for end point
            activity_type: One of road_running, trail_running, road_biking, mountain_biking, gravel_biking
            waypoints: Optional list of intermediate (lat, lon) tuples
            preferences: Optional dict with distance_target, elevation_gain, avoid_areas
        
        Returns:
            Dict with route data including geometry, distance, duration, elevation
        """
        try:
            # Validate ORS API key
            if not self.ors_api_key or not self.ors_api_key.strip():
                return {
                    'error': 'OpenRouteService API key is required. Please set OPENROUTE_API_KEY in .env file.',
                    'help': 'Get a free API key at https://openrouteservice.org/dev/#/signup'
                }
            
            # Validate activity type
            if activity_type not in self.profiles:
                return {
                    'error': f'Invalid activity type: {activity_type}',
                    'valid_types': list(self.profiles.keys())
                }
            
            profile = self.profiles[activity_type]
            
            # Create cache key
            coords = [start] + (waypoints or []) + [end]
            cache_key = f"{activity_type}:{json.dumps(coords)}"
            
            # Check cache (1 hour expiry)
            if cache_key in self.cache:
                cached_data, cached_time = self.cache[cache_key]
                if datetime.now() - cached_time < timedelta(hours=1):
                    logger.info(f"Returning cached route for {activity_type}")
                    return cached_data
            
            # Check rate limit
            if not ors_limiter.can_make_request():
                return {
                    'error': 'OpenRouteService daily rate limit reached (2000 requests/day).',
                    'help': 'Please try again tomorrow or upgrade your ORS plan.'
                }
            
            # Use OpenRouteService
            logger.info(f"Using OpenRouteService for {activity_type} routing")
            route_data = self._plan_with_ors(coords, profile, preferences)
            
            if route_data.get('error'):
                logger.error(f"ORS routing failed: {route_data.get('error')}")
                return route_data
            
            ors_limiter.record_request()
            self.cache[cache_key] = (route_data, datetime.now())
            return route_data
            
        except Exception as e:
            logger.error(f"Error planning route: {str(e)}", exc_info=True)
            return {'error': f'Routing error: {str(e)}'}
    
    def _plan_with_ors(self, 
                       coords: List[Tuple[float, float]], 
                       profile: Dict,
                       preferences: Optional[Dict] = None) -> Dict:
        """Plan route using OpenRouteService API with proper authentication"""
        try:
            api_profile = profile['api_profile']
            url = f"{self.ors_base_url}/v2/directions/{api_profile}/geojson"
            
            # Convert (lat, lon) to (lon, lat) for ORS
            ors_coords = [[lon, lat] for lat, lon in coords]
            
            payload = {
                'coordinates': ors_coords,
                'elevation': True,
                'instructions': True,
                'preference': 'recommended'
            }
            
            # Add activity-specific options
            options = {}
            
            # Only add avoid_features if there are items to avoid
            if 'avoid' in profile and profile['avoid']:
                options['avoid_features'] = profile['avoid']
            
            if preferences:
                if preferences.get('avoid_highways'):
                    # Note: 'highways' may not be valid for all profiles
                    # Only add if profile already has avoid_features
                    if 'avoid_features' in options:
                        options['avoid_features'].append('highways')
            
            # Only add options to payload if there are any
            if options and options.get('avoid_features'):
                payload['options'] = options
            
            # ORS Authentication: Use Authorization header for POST requests
            headers = {
                'Authorization': self.ors_api_key,
                'Content-Type': 'application/json',
                'Accept': 'application/json, application/geo+json, application/gpx+xml, img/png; charset=utf-8'
            }
            
            logger.info(f"ORS Request URL: {url}")
            logger.info(f"ORS Profile: {api_profile}")
            logger.info(f"ORS Coordinates: {len(ors_coords)} points")
            logger.info(f"ORS Payload: {payload}")
            
            timeout = ROUTING_CONFIG['api_config']['openrouteservice']['timeout']
            response = requests.post(url, json=payload, headers=headers, timeout=timeout)
            
            # Log response for debugging
            logger.info(f"ORS Response Status: {response.status_code}")
            
            if response.status_code != 200:
                error_msg = f"ORS API returned status {response.status_code}"
                try:
                    error_data = response.json()
                    error_msg = error_data.get('error', {}).get('message', error_msg)
                except Exception:
                    error_msg = response.text[:200]
                logger.error(f"ORS API error: {error_msg}")
                return {'error': f'OpenRouteService error: {error_msg}'}
            
            response.raise_for_status()
            data = response.json()
            return self._format_ors_response(data, profile)
            
        except requests.exceptions.Timeout:
            logger.error("ORS API timeout")
            return {'error': 'OpenRouteService request timed out. Please try again.'}
        except requests.exceptions.RequestException as e:
            logger.error(f"ORS API request error: {str(e)}")
            return {'error': f'Failed to connect to OpenRouteService: {str(e)}'}
        except Exception as e:
            logger.error(f"Error processing ORS response: {str(e)}", exc_info=True)
            return {'error': f'Error processing route data: {str(e)}'}
    

    
    def _format_ors_response(self, data: Dict, profile: Dict) -> Dict:
        """Format OpenRouteService response to standard format"""
        try:
            feature = data['features'][0]
            props = feature['properties']
            segments_list = props.get('segments') or []
            distance_km = props['summary']['distance'] / 1000
            duration_minutes = props['summary']['duration'] / 60
            # Running: derive duration from distance and configured speed.
            # Biking keeps the ORS duration.
            speed = profile.get('speed_kmh')
            if str(profile.get('api_profile', '')).startswith('foot-') and speed:
                duration_minutes = distance_km / speed * 60
            steps = [st for seg in segments_list for st in seg.get('steps', [])]
            ascent = sum(seg.get('ascent', 0) or 0 for seg in segments_list)
            descent = sum(seg.get('descent', 0) or 0 for seg in segments_list)
            
            return {
                'success': True,
                'provider': 'openrouteservice',
                'activity_type': profile['display_name'],
                'geometry': feature['geometry'],
                'distance_km': distance_km,
                'duration_minutes': duration_minutes,
                'elevation_gain_m': ascent,
                'elevation_loss_m': descent,
                'instructions': [
                    {
                        'text': step['instruction'],
                        'distance_m': step['distance'],
                        'duration_s': step['duration']
                    }
                    for step in steps
                ],
                'color': profile.get('color', '#3498db')
            }
        except Exception as e:
            logger.error(f"Error formatting ORS response: {str(e)}")
            return {'error': 'Failed to parse ORS response'}
    
    def optimize_waypoints(self, 
                          points: List[Tuple[float, float]], 
                          activity_type: str,
                          round_trip: bool = False) -> Dict:
        """
        Optimize the order of waypoints for shortest/best route
        
        Args:
            points: List of (lat, lon) tuples to visit
            activity_type: Type of activity
            round_trip: If True, return to start point
        
        Returns:
            Dict with optimized route order and route data
        """
        try:
            if activity_type not in self.profiles:
                return {'error': f'Invalid activity type: {activity_type}'}
            
            if len(points) < 2:
                return {'error': 'Need at least 2 points to optimize'}
            
            profile = self.profiles[activity_type]
            
            # Try ORS optimization endpoint
            if self.ors_api_key and ors_limiter.can_make_request():
                result = self._optimize_with_ors(points, profile, round_trip)
                if not result.get('error'):
                    ors_limiter.record_request()
                    return result
            
            # Fallback: simple greedy nearest-neighbor optimization
            logger.info("Using greedy optimization fallback")
            return self._optimize_greedy(points, profile, round_trip)
            
        except Exception as e:
            logger.error(f"Error optimizing waypoints: {str(e)}", exc_info=True)
            return {'error': f'Optimization error: {str(e)}'}
    
    def _optimize_with_ors(self, 
                          points: List[Tuple[float, float]], 
                          profile: Dict,
                          round_trip: bool) -> Dict:
        """Optimize waypoints using ORS optimization API"""
        try:
            api_profile = profile['api_profile']
            url = self.ors_optimization_url
            
            # Convert to ORS format
            jobs = [
                {'id': i, 'location': [lon, lat]}
                for i, (lat, lon) in enumerate(points)
            ]
            
            # For round trip, first and last point should be same
            vehicles = [{
                'id': 1,
                'profile': api_profile,
                'start': [points[0][1], points[0][0]],
                'end': [points[0][1], points[0][0]] if round_trip else [points[-1][1], points[-1][0]]
            }]
            
            payload = {
                'jobs': jobs,
                'vehicles': vehicles
            }
            
            headers = {
                'Authorization': self.ors_api_key,
                'Content-Type': 'application/json'
            }
            
            timeout = ROUTING_CONFIG['api_config']['openrouteservice']['timeout']
            response = requests.post(url, json=payload, headers=headers, timeout=timeout)
            response.raise_for_status()
            
            data = response.json()
            optimized_order = [step['location_index'] for step in data['routes'][0]['steps']]
            
            return {
                'success': True,
                'optimized_order': optimized_order,
                'total_distance_km': data['routes'][0]['distance'] / 1000,
                'total_duration_minutes': data['routes'][0]['duration'] / 60
            }
            
        except Exception as e:
            logger.error(f"ORS optimization error: {str(e)}")
            return {'error': f'ORS optimization failed: {str(e)}'}
    
    def _optimize_greedy(self, 
                        points: List[Tuple[float, float]], 
                        profile: Dict,
                        round_trip: bool) -> Dict:
        """Simple greedy nearest-neighbor optimization"""
        from math import radians, sin, cos, sqrt, atan2
        
        def distance(p1, p2):
            """Calculate distance between two lat/lon points (km)"""
            lat1, lon1 = radians(p1[0]), radians(p1[1])
            lat2, lon2 = radians(p2[0]), radians(p2[1])
            dlat = lat2 - lat1
            dlon = lon2 - lon1
            a = sin(dlat/2)**2 + cos(lat1) * cos(lat2) * sin(dlon/2)**2
            c = 2 * atan2(sqrt(a), sqrt(1-a))
            return 6371 * c  # Earth radius in km
        
        # Start with first point
        remaining = list(range(1, len(points)))
        order = [0]
        current = 0
        total_distance = 0
        
        # Greedy: always go to nearest unvisited point
        while remaining:
            nearest = min(remaining, key=lambda i: distance(points[current], points[i]))
            total_distance += distance(points[current], points[nearest])
            order.append(nearest)
            remaining.remove(nearest)
            current = nearest
        
        # Add return to start for round trip
        if round_trip:
            total_distance += distance(points[current], points[0])
            order.append(0)
        
        # Estimate duration based on profile speed
        speed = profile.get('speed_kmh', 10)
        duration_minutes = (total_distance / speed) * 60
        
        return {
            'success': True,
            'provider': 'greedy',
            'optimized_order': order,
            'total_distance_km': round(total_distance, 2),
            'total_duration_minutes': round(duration_minutes, 1),
            'note': 'Approximate optimization using greedy algorithm'
        }
    
    def get_elevation_profile(self, geometry: Dict) -> Dict:
        """
        Get elevation profile for a route geometry
        
        Args:
            geometry: GeoJSON LineString geometry
        
        Returns:
            Dict with elevation data points
        """
        try:
            # Extract coordinates from GeoJSON
            coords = geometry['coordinates']
            
            # Sample points (don't query elevation for every point, too many requests)
            sample_rate = max(1, len(coords) // 100)  # Max 100 elevation points
            sampled = coords[::sample_rate]
            
            # For now, return placeholder - we'd need elevation API
            # Could use Open-Elevation API or ORS elevation endpoint
            return {
                'success': True,
                'note': 'Elevation data requires additional API - use ORS route response',
                'sample_points': len(sampled)
            }
            
        except Exception as e:
            logger.error(f"Error getting elevation profile: {str(e)}")
            return {'error': 'Failed to get elevation profile'}
    
    def get_activity_profiles(self) -> Dict:
        """Get available activity profiles"""
        return {
            'profiles': {
                key: {
                    'display_name': prof['display_name'],
                    'speed_kmh': prof.get('speed_kmh'),
                    'color': prof.get('color'),
                    'surface_types': prof.get('surface_types', [])
                }
                for key, prof in self.profiles.items()
            }
        }

# Global instance
routing_service = RoutingService()

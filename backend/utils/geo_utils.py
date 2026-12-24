import math
from typing import Dict, Tuple, List, Any

EQUATORIAL_MAX_LAT = 23.5
MID_LATITUDE_MAX_LAT = 66.5


def identify_region(lat: float) -> Dict[str, str]:
    """
    Identify the climatic region based on latitude
    
    Args:
        lat (float): Latitude value
        
    Returns:
        dict: Region information with name and climate
    """
    abs_lat = abs(lat)

    # Same limits in both hemispheres. Zone names are keys in data/standard_data.json.
    if abs_lat <= EQUATORIAL_MAX_LAT:
        return {
            "name": "Equatorial",
            "climate": "Tropic"
        }
    elif abs_lat <= MID_LATITUDE_MAX_LAT:
        return {
            "name": "Mid-Latitude",
            "climate": "Sub-tropic & Temperate"
        }
    else:
        return {
            "name": "Polar",
            "climate": "Tundra & Polar"
        }

def calculate_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """
    Calculate distance between two points using Haversine formula
    
    Args:
        lat1 (float): Latitude of point 1
        lon1 (float): Longitude of point 1
        lat2 (float): Latitude of point 2
        lon2 (float): Longitude of point 2
        
    Returns:
        float: Distance in kilometers
    """
    # Radius of the Earth in kilometers
    R = 6371.0
    
    # Convert latitude and longitude from degrees to radians
    lat1_rad = math.radians(lat1)
    lon1_rad = math.radians(lon1)
    lat2_rad = math.radians(lat2)
    lon2_rad = math.radians(lon2)
    
    # Differences
    dlat = lat2_rad - lat1_rad
    dlon = lon2_rad - lon1_rad
    
    # Haversine formula
    a = math.sin(dlat / 2)**2 + math.cos(lat1_rad) * math.cos(lat2_rad) * math.sin(dlon / 2)**2
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    distance = R * c
    
    return distance

def estimate_timezone_offset(lon: float) -> int:
    """
    Estimate timezone offset in hours based on longitude
    
    Args:
        lon (float): Longitude
        
    Returns:
        int: Estimated timezone offset in hours
    """
    # Each 15 degrees of longitude corresponds to approximately 1 hour time difference
    return round(lon / 15)

def calculate_sun_position(lat: float, lon: float, date_time=None) -> Dict[str, Any]:
    """
    Calculate sun position and related information
    
    Args:
        lat (float): Latitude
        lon (float): Longitude
        date_time (datetime, optional): Date and time. Defaults to current time.
    
    Returns:
        dict: Sun position information
    """
    # This is a simplified placeholder implementation
    # For a real implementation, you would use a library like PyEphem or Skyfield
    
    import datetime
    
    if date_time is None:
        date_time = datetime.datetime.now()
    
    # Approximate day of year
    day_of_year = date_time.timetuple().tm_yday
    
    # Simplified calculation of sunrise/sunset times
    # This is very approximate and doesn't account for many factors
    # For accurate calculations, use a specialized library
    
    # Day length variation based on latitude and day of year
    day_angle = 2 * math.pi * (day_of_year - 1) / 365
    declination = 0.4093 * math.sin(day_angle - 1.405)
    day_length = 24 - 7.7 * abs(lat) / 90 * math.cos(day_angle)
    
    # Rough sunrise time (hours past midnight)
    sunrise_time = 12 - day_length / 2
    
    # Convert to datetime
    sunrise_dt = datetime.datetime(
        date_time.year, date_time.month, date_time.day,
        int(sunrise_time), int((sunrise_time % 1) * 60)
    )
    
    # Sunset time is sunrise + day_length
    sunset_dt = sunrise_dt + datetime.timedelta(hours=day_length)
    
    return {
        "day_length": day_length,
        "sunrise": sunrise_dt,
        "sunset": sunset_dt,
        "declination": declination,
    }
from typing import Dict, Any, List

def analyze_conditions(
    factors: Dict[str, Any], standard_data: Dict[str, Any]
) -> Dict[str, Any]:
    """
    Analyze weather conditions for running and biking

    Args:
        factors (dict): Weather factors including temperature, precipitation, etc.
        standard_data (dict): Standard reference data for the region

    Returns:
        dict: Ratings for running and biking
    """
    # Analyze each factor
    factor_ratings = {
        "temperature": analyze_temperature(
            factors["temperature"]["celsius"], standard_data
        ),
        "precipitation": analyze_precipitation(factors["precipitation"], standard_data),
        "wind_speed": analyze_wind_speed(factors["wind_speed"]["kmh"], standard_data),
        "humidity": analyze_humidity(factors["humidity"], standard_data),
        "uv_index": analyze_uv_index(factors["uv_index"], standard_data),
        "pollen": analyze_pollen(factors["pollen"], standard_data),
    }

    # Calculate running rating (equal weight for all factors)
    running_factors = [
        get_rating_value(factor_ratings["temperature"]),
        get_rating_value(factor_ratings["precipitation"]),
        get_rating_value(factor_ratings["wind_speed"]),
        get_rating_value(factor_ratings["humidity"]),
        get_rating_value(factor_ratings["uv_index"]),
        get_rating_value(factor_ratings["pollen"]),
    ]

    running_result = calculate_overall_rating(running_factors)

    # Biking uses weighted scoring (more sensitive to precipitation and wind)
    biking_weights = {
        "temperature": 1.0,
        "precipitation": 1.5,
        "wind_speed": 1.5,
        "humidity": 1.0,
        "uv_index": 1.0,
        "pollen": 1.0,
    }

    biking_factors = [
        (
            get_rating_value(factor_ratings["temperature"]),
            biking_weights["temperature"],
        ),
        (
            get_rating_value(factor_ratings["precipitation"]),
            biking_weights["precipitation"],
        ),
        (get_rating_value(factor_ratings["wind_speed"]), biking_weights["wind_speed"]),
        (get_rating_value(factor_ratings["humidity"]), biking_weights["humidity"]),
        (get_rating_value(factor_ratings["uv_index"]), biking_weights["uv_index"]),
        (get_rating_value(factor_ratings["pollen"]), biking_weights["pollen"]),
    ]

    biking_result = calculate_overall_rating_weighted(biking_factors)

    return {
        "running": running_result,
        "biking": biking_result,
        "factor_ratings": factor_ratings,
    }

def calculate_overall_rating_weighted(
    rating_values_with_weights: List[tuple],
) -> Dict[str, Any]:
    """
    Calculate overall rating from individual factor ratings with weights

    Args:
        rating_values_with_weights (list): List of tuples (rating_value, weight)

    Returns:
        dict: Overall rating and confidence (0-100%)
    """
    # Calculate weighted total score
    weighted_total = sum(value * weight for value, weight in rating_values_with_weights)

    # Calculate maximum possible weighted score
    max_weighted = sum(2.0 * weight for _, weight in rating_values_with_weights)

    # Calculate confidence percentage (ensure it's between 0 and 100)
    percentage = (weighted_total / max_weighted) * 100 if max_weighted > 0 else 50
    percentage = min(100, max(0, percentage))  # Clamp between 0 and 100

    # Determine overall rating (a Bad factor, value 0, caps it at Moderate)
    has_bad_factor = any(value == 0 for value, _ in rating_values_with_weights)
    if percentage >= 80 and not has_bad_factor:
        rating = "Good"
    elif percentage >= 40:
        rating = "Moderate"
    else:
        rating = "Bad"

    return {"rating": rating, "confidence": round(percentage)}

def analyze_temperature(celsius: float, std_data: Dict[str, Any]) -> str:
    """
    Analyze temperature against standard data

    Args:
        celsius (float): Temperature in Celsius
        std_data (dict): Standard data for the region

    Returns:
        str: Rating ("Good", "Moderate", or "Bad")
    """
    temp_data = std_data["temperature"]

    # Check if temperature is in the "good" range
    if len(temp_data["good"]) >= 2 and celsius >= temp_data["good"][0] and celsius <= temp_data["good"][1]:
        return "Good"

    # Check if temperature is in the "moderate" range
    moderate = temp_data["moderate"]
    if isinstance(moderate, list):
        # Handle different moderate formats
        if len(moderate) >= 4:
            # Format [min1, max1, min2, max2] - two separate ranges
            if (celsius >= moderate[0] and celsius <= moderate[1]) or \
                (celsius >= moderate[2] and celsius <= moderate[3]):
                return "Moderate"
        elif len(moderate) >= 2:
            # Format [min, max] - single range
            if celsius >= moderate[0] and celsius <= moderate[1]:
                return "Moderate"

    # If not good or moderate, it's bad
    return "Bad"

def analyze_precipitation(precip: float, std_data: Dict[str, Any]) -> str:
    """
    Analyze precipitation against standard data

    Args:
        precip (float): Precipitation percentage
        std_data (dict): Standard data for the region

    Returns:
        str: Rating ("Good", "Moderate", or "Bad")
    """
    precip_data = std_data["precipitation"]

    if precip <= precip_data["good"]:
        return "Good"
    elif precip <= precip_data["moderate"]:
        return "Moderate"
    else:
        return "Bad"

def analyze_wind_speed(kmh: float, std_data: Dict[str, Any]) -> str:
    """
    Analyze wind speed against standard data

    Args:
        kmh (float): Wind speed in km/h
        std_data (dict): Standard data for the region

    Returns:
        str: Rating ("Good", "Moderate", or "Bad")
    """
    wind_data = std_data["wind_speed"]

    if kmh <= wind_data["good"]:
        return "Good"
    elif kmh <= wind_data["moderate"]:
        return "Moderate"
    else:
        return "Bad"

def analyze_humidity(humidity: float, std_data: Dict[str, Any]) -> str:
    """
    Analyze humidity against standard data

    Args:
        humidity (float): Humidity percentage
        std_data (dict): Standard data for the region

    Returns:
        str: Rating ("Good", "Moderate", or "Bad")
    """
    humid_data = std_data["humidity"]

    if humidity >= humid_data["good"][0] and humidity <= humid_data["good"][1]:
        return "Good"
    elif humidity >= humid_data["moderate"][0] and humidity <= humid_data["moderate"][1]:
        return "Moderate"
    else:
        return "Bad"

def analyze_uv_index(uv: float, std_data: Dict[str, Any]) -> str:
    """
    Analyze UV index against standard data

    Args:
        uv (float): UV index
        std_data (dict): Standard data for the region

    Returns:
        str: Rating ("Good", "Moderate", or "Bad")
    """
    uv_data = std_data["uv_index"]

    if uv <= uv_data["good"]:
        return "Good"
    elif uv <= uv_data["moderate"]:
        return "Moderate"
    else:
        return "Bad"

def analyze_pollen(pollen: float, std_data: Dict[str, Any]) -> str:
    """
    Analyze pollen count against standard data

    Args:
        pollen (float): Pollen count
        std_data (dict): Standard data for the region

    Returns:
        str: Rating ("Good", "Moderate", or "Bad")
    """
    pollen_data = std_data["pollen"]

    if pollen <= pollen_data["good"]:
        return "Good"
    elif pollen <= pollen_data["moderate"]:
        return "Moderate"
    else:
        return "Bad"

def get_rating_value(rating: str) -> float:
    """
    Convert rating string to numerical value

    Args:
        rating (str): Rating string

    Returns:
        float: Numerical value
    """
    ratings = {
        "Good": 2.0,
        "Moderate": 1.0,
        "Bad": 0.0
    }

    return ratings.get(rating, 1.0)

def calculate_overall_rating(rating_values: List[float]) -> Dict[str, Any]:
    """
    Calculate overall rating from individual factor ratings

    Args:
        rating_values (list): List of numerical ratings

    Returns:
        dict: Overall rating and confidence
    """
    # Calculate total score
    total = sum(rating_values)

    # Calculate maximum possible score
    max_possible = len([r for r in rating_values if isinstance(r, (int, float))]) * 2

    # Calculate confidence percentage
    percentage = (total / max_possible) * 100 if max_possible > 0 else 50

    # Determine overall rating (a Bad factor, value 0, caps it at Moderate)
    has_bad_factor = any(value == 0 for value in rating_values)
    if percentage >= 80 and not has_bad_factor:
        rating = "Good"
    elif percentage >= 40:
        rating = "Moderate"
    else:
        rating = "Bad"

    return {
        "rating": rating,
        "confidence": round(percentage)
    }
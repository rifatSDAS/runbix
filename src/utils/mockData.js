/**
 * Mock data generation for the RunBiX application
 * These utilities simulate API responses when working without a backend
 */

/**
 * Create demo forecast data for testing when backend is unavailable
 * @param {number} lat - Latitude
 * @param {number} lng - Longitude
 * @returns {Object} - Demo forecast data
 */
function createDemoForecast(lat, lng) {
  // Determine region based on latitude
  let latitudinalPosition, climaticZone;
  const absLat = Math.abs(lat);

  if ((absLat <= 45 && lat >= 0) || (absLat <= 35 && lat < 0)) {
    latitudinalPosition = "Equatorial";
    climaticZone = "Tropic";
  } else if (
    (absLat > 45 && absLat <= 65 && lat >= 0) ||
    (absLat > 35 && absLat <= 55 && lat < 0)
  ) {
    latitudinalPosition = "Mid-Latitude";
    climaticZone = "Sub-tropic & Temperate";
  } else {
    latitudinalPosition = "Polar";
    climaticZone = "Tundra & Polar";
  }

  // Create demo forecast for 5 days (changed from 7 to 5)
  const today = new Date();
  const forecast = [];

  for (let i = 0; i < 5; i++) {
    const date = new Date(today);
    date.setDate(date.getDate() + i);
    const dateStr = date.toISOString().split("T")[0];

    // Generate some randomized values based on the region
    let tempC,
      precipitation,
      windSpeed,
      humidity,
      uvIndex,
      pollen,
      weatherDesc,
      weatherIcon;

    if (latitudinalPosition === "Equatorial") {
      tempC = 25 + (i % 3) - 1; // 24-27°C
      precipitation = (i * 5) % 30; // 0-25%
      windSpeed = 8 + (i % 4); // 8-11 km/h
      humidity = 65 + ((i * 3) % 15); // 65-79%
      uvIndex = 7 - (i % 3); // 5-7
      pollen = 40 + ((i * 7) % 30); // 40-69

      // Randomly select weather description and icon
      const weatherTypes = [
        { desc: "Partly cloudy", icon: "02d" },
        { desc: "Scattered clouds", icon: "03d" },
        { desc: "Light rain", icon: "10d" },
        { desc: "Clear sky", icon: "01d" },
      ];
      const weatherIndex = Math.floor(Math.random() * weatherTypes.length);
      weatherDesc = weatherTypes[weatherIndex].desc;
      weatherIcon = weatherTypes[weatherIndex].icon;
    } else if (latitudinalPosition === "Mid-Latitude") {
      tempC = 16 + (i % 7) - 3; // 13-19°C
      precipitation = (i * 7) % 40; // 0-35%
      windSpeed = 12 + (i % 6); // 12-17 km/h
      humidity = 50 + ((i * 5) % 25); // 50-74%
      uvIndex = 4 - (i % 3); // 2-4
      pollen = 70 + ((i * 10) % 60); // 70-129

      // Randomly select weather description and icon
      const weatherTypes = [
        { desc: "Scattered clouds", icon: "03d" },
        { desc: "Moderate rain", icon: "10d" },
        { desc: "Partly cloudy", icon: "02d" },
        { desc: "Overcast", icon: "04d" },
        { desc: "Clear sky", icon: "01d" },
      ];
      const weatherIndex = Math.floor(Math.random() * weatherTypes.length);
      weatherDesc = weatherTypes[weatherIndex].desc;
      weatherIcon = weatherTypes[weatherIndex].icon;
    } else {
      // Polar
      tempC = 8 + (i % 5) - 2; // 6-11°C
      precipitation = (i * 8) % 35; // 0-32%
      windSpeed = 18 + (i % 8); // 18-25 km/h
      humidity = 40 + ((i * 4) % 15); // 40-54%
      uvIndex = 2; // Consistently low
      pollen = 15 + ((i * 3) % 10); // 15-24

      // Randomly select weather description and icon
      const weatherTypes = [
        { desc: "Cloudy", icon: "04d" },
        { desc: "Light snow", icon: "13d" },
        { desc: "Windy", icon: "50d" },
        { desc: "Clear sky", icon: "01d" },
      ];
      const weatherIndex = Math.floor(Math.random() * weatherTypes.length);
      weatherDesc = weatherTypes[weatherIndex].desc;
      weatherIcon = weatherTypes[weatherIndex].icon;
    }

    const tempF = (tempC * 9) / 5 + 32;
    const windSpeedMph = windSpeed * 0.621371;

    // Calculate ratings
    const tempRating =
      tempC >= 18 && tempC <= 27
        ? "Good"
        : (tempC >= 10 && tempC < 18) || (tempC > 27 && tempC <= 32)
        ? "Moderate"
        : "Bad";
    const precipRating =
      precipitation <= 20 ? "Good" : precipitation <= 50 ? "Moderate" : "Bad";
    const windRating =
      windSpeed <= 16 ? "Good" : windSpeed <= 24 ? "Moderate" : "Bad";
    const humidRating =
      humidity >= 40 && humidity <= 60
        ? "Good"
        : humidity > 60 && humidity <= 80
        ? "Moderate"
        : "Bad";
    const uvRating = uvIndex <= 5 ? "Good" : uvIndex <= 8 ? "Moderate" : "Bad";
    const pollenRating =
      pollen <= 50 ? "Good" : pollen <= 100 ? "Moderate" : "Bad";

    // Calculate overall ratings
    const ratings = {
      Good: 2,
      Moderate: 1,
      Bad: 0,
    };

    // Running rating
    const runningFactors = [
      tempRating,
      precipRating,
      windRating,
      humidRating,
      uvRating,
      pollenRating,
    ];
    const runningValues = runningFactors.map((r) => ratings[r]);
    const runningTotal = runningValues.reduce((sum, val) => sum + val, 0);
    const maxPossible = runningFactors.length * 2;
    const runningPercentage = (runningTotal / maxPossible) * 100;

    let runningRating, runningConfidence;
    if (runningPercentage >= 75 && !runningValues.includes(0)) {
      runningRating = "Good";
      runningConfidence = Math.round(runningPercentage);
    } else if (runningPercentage >= 40) {
      runningRating = "Moderate";
      runningConfidence = Math.round(runningPercentage);
    } else {
      runningRating = "Bad";
      runningConfidence = Math.round(runningPercentage);
    }

    // Biking rating (more sensitive to precipitation and wind)
    const bikingFactors = [
      tempRating,
      precipRating === "Good"
        ? "Good"
        : precipRating === "Moderate"
        ? "Bad"
        : "Bad",
      windRating === "Good"
        ? "Good"
        : windRating === "Moderate"
        ? "Moderate"
        : "Bad",
      humidRating,
      uvRating,
      pollenRating,
    ];
    const bikingValues = bikingFactors.map((r) => ratings[r]);
    const bikingTotal = bikingValues.reduce((sum, val) => sum + val, 0);
    const bikingPercentage = (bikingTotal / maxPossible) * 100;

    let bikingRating, bikingConfidence;
    if (bikingPercentage >= 75 && !bikingValues.includes(0)) {
      bikingRating = "Good";
      bikingConfidence = Math.round(bikingPercentage);
    } else if (bikingPercentage >= 40) {
      bikingRating = "Moderate";
      bikingConfidence = Math.round(bikingPercentage);
    } else {
      bikingRating = "Bad";
      bikingConfidence = Math.round(bikingPercentage);
    }

    forecast.push({
      date: dateStr,
      factors: {
        temperature: {
          celsius: Math.round(tempC * 10) / 10,
          fahrenheit: Math.round(tempF * 10) / 10,
        },
        precipitation: Math.round(precipitation),
        wind_speed: {
          kmh: Math.round(windSpeed * 10) / 10,
          mph: Math.round(windSpeedMph * 10) / 10,
        },
        humidity: Math.round(humidity),
        uv_index: Math.round(uvIndex * 10) / 10,
        pollen: Math.round(pollen),
      },
      weather_description: weatherDesc,
      weather_icon: weatherIcon,
      running: {
        rating: runningRating,
        confidence: runningConfidence,
      },
      biking: {
        rating: bikingRating,
        confidence: bikingConfidence,
      },
      factor_ratings: {
        temperature: tempRating,
        precipitation: precipRating,
        wind_speed: windRating,
        humidity: humidRating,
        uv_index: uvRating,
        pollen: pollenRating,
      },
    });
  }

  return {
    location: {
      lat: lat,
      lng: lng,
      latitudinal_position: latitudinalPosition,
      climatic_zone: climaticZone,
    },
    forecast: forecast,
  };
}

/**
 * Generate a mock AI assistant response
 * @param {string} query - User query
 * @param {Object} context - Context information about location and forecast
 * @returns {string} - Response text
 */
function getMockAssistantResponse(query, context = {}) {
  const lowercaseQuery = query.toLowerCase();

  // General query patterns
  if (lowercaseQuery.includes("hello") || lowercaseQuery.includes("hi")) {
    return "Hi there! I'm your RunBiX assistant. How can I help with your running or biking questions today?";
  }

  if (lowercaseQuery.includes("thank")) {
    return "You're welcome! Let me know if you need any more advice for your outdoor activities.";
  }

  // If no location context is provided, give a general response
  if (!context.location) {
    return "To give you the most helpful advice, please select a location on the map first. Then I can provide personalized recommendations based on the forecast for that area.";
  }

  // Location-specific responses
  const region = context.location.region;

  // Weather/forecast questions
  if (
    lowercaseQuery.includes("weather") ||
    lowercaseQuery.includes("forecast")
  ) {
    if (context.forecast && context.forecast.length > 0) {
      const today = context.forecast[0];
      return `Today in this ${region} region, expect ${
        today.weather_description
      } conditions with a temperature of ${
        today.factors.temperature.celsius
      }°C, ${
        today.factors.precipitation
      }% chance of precipitation, and wind speeds of ${
        today.factors.wind_speed.kmh
      } km/h. The conditions are rated ${today.running.rating.toLowerCase()} for running and ${today.biking.rating.toLowerCase()} for biking.`;
    } else {
      return `I don't have detailed forecast information for your location yet, but generally in ${region} regions, you should prepare for ${
        region === "Equatorial"
          ? "warm and humid"
          : region === "Mid-Latitude"
          ? "variable"
          : "cold and potentially windy"
      } conditions.`;
    }
  }

  // Activity recommendations
  if (lowercaseQuery.includes("run") || lowercaseQuery.includes("running")) {
    if (region === "Equatorial") {
      return "For running in this equatorial region, I recommend early morning or evening runs to avoid the heat. Stay hydrated, wear lightweight moisture-wicking clothing, and apply sunscreen. Look for shaded routes if possible, and adjust your pace expectations in high heat and humidity.";
    } else if (region === "Mid-Latitude") {
      return "This mid-latitude region offers good running conditions throughout much of the year. Spring and fall are typically ideal, while summer runs might require heat management strategies and winter runs call for proper layering. Trail running can be particularly rewarding here with the seasonal changes in scenery.";
    } else {
      return "Running in polar regions requires special attention to conditions. Dress in appropriate layers, protect extremities from cold, and be aware of potentially icy surfaces. Consider trail running shoes with good traction, and always check weather forecasts as conditions can change rapidly.";
    }
  }

  if (
    lowercaseQuery.includes("bike") ||
    lowercaseQuery.includes("biking") ||
    lowercaseQuery.includes("cycling")
  ) {
    if (region === "Equatorial") {
      return "Cycling in this equatorial region is best in the early morning before the heat builds up. Stay well-hydrated, protect yourself from the sun, and consider a slightly more conservative pace than usual. For longer rides, electrolyte replacement is particularly important in this climate.";
    } else if (region === "Mid-Latitude") {
      return "This mid-latitude region provides varied cycling experiences throughout the year. Spring and fall offer optimal conditions, while summer rides benefit from early starts and extra hydration. In winter, consider appropriate clothing layers, potentially wider tires, and be sure to use lights for visibility during shorter days.";
    } else {
      return "Cycling in polar regions presents unique challenges but can be rewarding. For winter conditions, consider a fat bike or studded tires. Wind protection is crucial, and be prepared for rapidly changing weather. Indoor training is always a good backup option during extreme conditions.";
    }
  }

  // Best time queries
  if (
    lowercaseQuery.includes("best time") ||
    lowercaseQuery.includes("when should")
  ) {
    if (region === "Equatorial") {
      return "In equatorial regions like this, the best times for outdoor activities are early morning (5-8 AM) or evening (after 5 PM) to avoid peak heat and UV radiation. Early morning typically has the lowest humidity as well.";
    } else if (region === "Mid-Latitude") {
      return "In this mid-latitude region, optimal times vary by season. During summer, early morning or evening is preferable to avoid midday heat. In winter, midday offers warmer temperatures and better light. Spring and fall usually provide comfortable conditions throughout most of the day.";
    } else {
      return "In polar regions like this, the middle of the day generally offers the best conditions with warmer temperatures and optimal visibility. During winter months with limited daylight, plan your activities during the available light hours and always check for changing weather conditions.";
    }
  }

  // Clothing/gear questions
  if (
    lowercaseQuery.includes("wear") ||
    lowercaseQuery.includes("clothes") ||
    lowercaseQuery.includes("gear") ||
    lowercaseQuery.includes("equipment")
  ) {
    if (region === "Equatorial") {
      return "For this equatorial region, wear lightweight, moisture-wicking clothing to manage heat and sweat. UV protection is essential - use sunscreen, sunglasses, and a hat with a brim. Hydration gear like a water bottle or hydration pack is crucial. For evening activities, consider lightweight reflective gear for visibility.";
    } else if (region === "Mid-Latitude") {
      return "For this mid-latitude region, layering is key as conditions can change. Start with a moisture-wicking base layer, add an insulating mid-layer if cooler, and have a wind/water resistant shell available. In summer, switch to lightweight, breathable clothing with sun protection. Footwear should be appropriate for the terrain you'll encounter.";
    } else {
      return "In this polar region, focus on retaining heat with proper layering: a moisture-wicking base layer, an insulating middle layer (fleece or down), and a windproof outer shell. Protect extremities with quality gloves, warm socks, and headwear. Consider face protection in very cold conditions, and always have extra layers available.";
    }
  }

  // Generic fallback response
  return `Based on your location in the ${region} region, I can provide personalized advice for running and biking activities. Would you like recommendations about timing, routes, clothing, or something else?`;
}

// Export functions
export { createDemoForecast, getMockAssistantResponse };
// Mock Forecast data
function generateMockForecast(lat, lng, regionName) {
    const processed = [];
    const today = new Date();

    // Generate mock data for 7 days
    for (let i = 0; i < 7; i++) {
        const date = new Date(today);
        date.setDate(date.getDate() + i);

        // Generate random values based on the region
        let tempC, precipitation, windSpeedKmh, humidity, uvIndex, pollen;
        let weatherDesc, weatherIcon;

        if (regionName === "Equatorial") {
            tempC = 25 + (Math.random() * 6 - 3); // 22-28°C
            precipitation = Math.floor(Math.random() * 30); // 0-30%
            windSpeedKmh = 8 + Math.random() * 4; // 8-12 km/h
            humidity = 65 + Math.floor(Math.random() * 15); // 65-80%
            uvIndex = 7 + Math.random() * 3 - 1.5; // 5.5-8.5
            pollen = 40 + Math.floor(Math.random() * 30); // 40-70
            weatherDesc = "Partly cloudy";
            weatherIcon = "02d";
        } else if (regionName === "Mid-Latitude") {
            tempC = 16 + (Math.random() * 8 - 4); // 12-20°C
            precipitation = Math.floor(Math.random() * 40); // 0-40%
            windSpeedKmh = 12 + Math.random() * 6; // 12-18 km/h
            humidity = 50 + Math.floor(Math.random() * 20); // 50-70%
            uvIndex = 4 + Math.random() * 2 - 1; // 3-5
            pollen = 70 + Math.floor(Math.random() * 60); // 70-130
            weatherDesc = "Scattered clouds";
            weatherIcon = "03d";
        } else { // Polar
            tempC = 8 + (Math.random() * 6 - 3); // 5-11°C
            precipitation = Math.floor(Math.random() * 35); // 0-35%
            windSpeedKmh = 18 + Math.random() * 8; // 18-26 km/h
            humidity = 40 + Math.floor(Math.random() * 15); // 40-55%
            uvIndex = 2 + Math.random() - 0.5; // 1.5-2.5
            pollen = 15 + Math.floor(Math.random() * 15); // 15-30
            weatherDesc = "Cloudy";
            weatherIcon = "04d";
        }

        const tempF = (tempC * 9 / 5) + 32;
        const windSpeedMph = windSpeedKmh * 0.621371;

        processed.push({
            date: date,
            weather: {
                description: weatherDesc,
                icon: weatherIcon
            },
            factors: {
                temperature: {
                    celsius: Math.round(tempC * 10) / 10,
                    fahrenheit: Math.round(tempF * 10) / 10
                },
                precipitation: Math.round(precipitation),
                windSpeed: {
                    kmh: Math.round(windSpeedKmh * 10) / 10,
                    mph: Math.round(windSpeedMph * 10) / 10
                },
                humidity: Math.round(humidity),
                uvIndex: Math.round(uvIndex * 10) / 10,
                pollen: Math.round(pollen)
            }
        });
    }

    return processed;
}
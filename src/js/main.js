// Standard data for determining conditions
const standardData = {
    "Equatorial": {
        "temperature": {
            "good": [18, 27],
            "moderate": [27, 32]
        },
        "precipitation": {
            "good": 20,
            "moderate": 50
        },
        "wind_speed": {
            "good": 16,
            "moderate": 24
        },
        "humidity": {
            "good": [40, 60],
            "moderate": [60, 80]
        },
        "uv_index": {
            "good": 5,
            "moderate": 8
        },
        "pollen": {
            "good": 50,
            "moderate": 100
        }
    },
    "Mid-Latitude": {
        "temperature": {
            "good": [10, 22],
            "moderate": [2, 10, 22, 29]
        },
        "precipitation": {
            "good": 20,
            "moderate": 50
        },
        "wind_speed": {
            "good": 16,
            "moderate": 24
        },
        "humidity": {
            "good": [30, 60],
            "moderate": [60, 80]
        },
        "uv_index": {
            "good": 3,
            "moderate": 6
        },
        "pollen": {
            "good": 50,
            "moderate": 150
        }
    },
    "Polar": {
        "temperature": {
            "good": [10, 16],
            "moderate": [2, 10]
        },
        "precipitation": {
            "good": 20,
            "moderate": 40
        },
        "wind_speed": {
            "good": 16,
            "moderate": 32
        },
        "humidity": {
            "good": [40, 60],
            "moderate": [20, 40]
        },
        "uv_index": {
            "good": 3,
            "moderate": 6
        },
        "pollen": {
            "good": 20,
            "moderate": 50
        }
    }
};

// Global variables
// Declare map variable at the top level
let map = null;
let drawnItems;
let currentLocationInfo = null;
let useMetric = true; // true for Celsius/km, false for Fahrenheit/miles
let currentForecast = null;

// DOM Elements
const unitToggle = document.getElementById('unit-toggle');
const unitDisplay = document.getElementById('unit-display');
const forecastContainer = document.getElementById('forecast-container');
const forecastTemplate = document.getElementById('forecast-card-template');
const tabs = document.querySelectorAll('.tab');
const tabContents = document.querySelectorAll('.tab-content');

// Initialize on page load
document.addEventListener('DOMContentLoaded', initializeApp);

function initializeApp() {
    // Initialize the map
    initMap();

    // Set up tab switching
    setupTabs();

    // Initialize AI assistant
    initializeAssistant();

    // Set up event listeners
    unitToggle.addEventListener('change', handleUnitToggle);
}

function setupTabs() {
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            const tabId = tab.getAttribute('data-tab');

            // Remove active class from all tabs and contents
            tabs.forEach(t => t.classList.remove('active'));
            tabContents.forEach(content => content.classList.remove('active'));

            // Add active class to clicked tab and corresponding content
            tab.classList.add('active');
            document.getElementById(`${tabId}-tab`).classList.add('active');
        });
    });
}

function initMap() {
    // Create map
    map = L.map('map').setView([20, 0], 2);

    // Add OpenStreetMap tile layer
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19
    }).addTo(map);

    // Initialize FeatureGroup for drawn items
    drawnItems = new L.FeatureGroup();
    map.addLayer(drawnItems);

    // Initialize Draw control
    const drawControl = new L.Control.Draw({
        draw: {
            polyline: {
                shapeOptions: {
                    color: '#3498db',
                    weight: 5
                }
            },
            polygon: false,
            circle: false,
            rectangle: false,
            circlemarker: false,
            marker: true
        },
        edit: {
            featureGroup: drawnItems,
            remove: true
        }
    });
    map.addControl(drawControl);

    // Add search control
    const searchControl = new L.Control.Search({
        url: 'https://nominatim.openstreetmap.org/search?format=json&q={s}',
        jsonpParam: 'json_callback',
        propertyName: 'display_name',
        propertyLoc: ['lat', 'lon'],
        marker: L.circleMarker([0, 0], {radius: 8, color: '#3498db', fillColor: '#3498db', fillOpacity: 0.8}),
        autoCollapse: true,
        autoType: false,
        minLength: 2,
        moveToLocation: function (latlng, title, map) {
            map.setView(latlng, 10);
            updateLocationInfo(latlng.lat, latlng.lng);
        }
    });
    map.addControl(searchControl);

    // Event Listeners
    map.on('click', function (e) {
        updateLocationInfo(e.latlng.lat, e.latlng.lng);
    });

    map.on('draw:created', function (e) {
        const layer = e.layer;

        // Clear existing drawn items
        drawnItems.clearLayers();

        // Add new layer
        drawnItems.addLayer(layer);

        // Handle different types of drawn items
        if (layer instanceof L.Marker) {
            // Get coordinates from marker
            const latlng = layer.getLatLng();
            updateLocationInfo(latlng.lat, latlng.lng);
        } else if (layer instanceof L.Polyline) {
            // It's a route - use the start point
            const latlngs = layer.getLatLngs();
            const startPoint = latlngs[0];
            updateLocationInfo(startPoint.lat, startPoint.lng);
        }
    });
}

function updateLocationInfo(lat, lng) {
    // Identify region
    const region = identifyRegion(lat);

    // Update UI
    document.getElementById('region').textContent = region.name;
    document.getElementById('climate').textContent = region.climate;
    document.getElementById('coordinates').textContent = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;

    // Save current location info
    currentLocationInfo = {
        lat: lat,
        lng: lng,
        region: region.name,
        climate: region.climate
    };

    // Fetch weather forecast
    fetchWeatherForecast(lat, lng, region.name);

    // Enable assistant input after location is selected
    document.getElementById('user-input').disabled = false;
    document.getElementById('send-button').disabled = false;

    // Add a message to the chat about the new location
    addAssistantMessage(
        `I see you've selected a location in the ${region.name} region (${region.climate}). How can I help with your running or biking plans?`
    );
}

function identifyRegion(lat) {
    const absLat = Math.abs(lat);

    if ((lat >= 0 && absLat <= 45) || (lat < 0 && absLat <= 35)) {
        return {
            name: "Equatorial",
            climate: "Tropical"
        };
    } else if ((lat >= 0 && absLat > 45 && absLat <= 65) || (lat < 0 && absLat > 35 && absLat <= 55)) {
        return {
            name: "Mid-Latitude",
            climate: "Sub-tropical & Temperate"
        };
    } else {
        return {
            name: "Polar",
            climate: "Tundra & Polar"
        };
    }
}

function handleUnitToggle() {
    useMetric = !unitToggle.checked;

    // Update UI
    unitDisplay.textContent = useMetric ? '°C & km/h' : '°F & mph';

    // Update forecast display if we have forecast data
    if (currentLocationInfo) {
        const forecastCards = document.querySelectorAll('.forecast-card');

        forecastCards.forEach(card => {
            const tempElement = card.querySelector('.temp-value');
            const windElement = card.querySelector('.wind-value');

            // Get data attributes
            const tempC = parseFloat(card.dataset.tempC);
            const tempF = parseFloat(card.dataset.tempF);
            const windKmh = parseFloat(card.dataset.windKmh);
            const windMph = parseFloat(card.dataset.windMph);

            // Update displayed values
            if (tempElement && windElement) {
                tempElement.textContent = useMetric ? `${tempC}°C` : `${tempF}°F`;
                windElement.textContent = useMetric ? `${windKmh} km/h` : `${windMph} mph`;
            }
        });
    }
}

async function fetchWeatherForecast(lat, lng, regionName) {
    // Show loading state
    forecastContainer.innerHTML =
        '<div class="loading"><i class="fas fa-spinner spinner"></i> Loading forecast...</div>';

    try {
        // In a real application, you would make an API call here
        // For this example, we'll use mock data

        // Generate mock data
        const mockData = generateMockForecast(lat, lng, regionName);

        // Simulate network delay
        await new Promise(resolve => setTimeout(resolve, 1000));

        // Display the forecast
        displayForecast(mockData, regionName);

    } catch (error) {
        console.error('Error fetching weather data:', error);

        // Show error message in UI
        forecastContainer.innerHTML = `
            <div class="error-message">
                <i class="fas fa-exclamation-circle"></i>
                <p>Error loading forecast: ${error.message || 'Network error'}</p>
                <button id="retry-button" class="retry-button">Retry</button>
            </div>
        `;

        // Add retry functionality
        document.getElementById('retry-button')?.addEventListener('click', () => {
            fetchWeatherForecast(lat, lng, regionName);
        });
    }
}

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

function displayForecast(forecastData, regionName) {
    // Clear forecast container
    forecastContainer.innerHTML = '';

    // Store forecast data for assistant to use
    currentForecast = {
        data: forecastData,
        region: regionName
    };

    // Process each day's forecast
    forecastData.forEach(day => {
        // Clone the template
        const cardClone = forecastTemplate.content.cloneNode(true);
        const card = cardClone.querySelector('.forecast-card');

        // Format date
        const date = day.date;
        const formattedDate = date.toLocaleDateString('en-US', {
            weekday: 'short',
            month: 'short',
            day: 'numeric'
        });

        // Set date and weather info
        cardClone.querySelector('.date').textContent = formattedDate;
        cardClone.querySelector('.weather-desc').textContent = day.weather.description;
        cardClone.querySelector('.weather-icon').src =
            `https://openweathermap.org/img/wn/${day.weather.icon}@2x.png`;

        // Store temperature and wind values as data attributes for unit toggling
        card.dataset.tempC = day.factors.temperature.celsius;
        card.dataset.tempF = day.factors.temperature.fahrenheit;
        card.dataset.windKmh = day.factors.windSpeed.kmh;
        card.dataset.windMph = day.factors.windSpeed.mph;

        // Set factor values
        cardClone.querySelector('.temp-value').textContent = useMetric ?
            `${day.factors.temperature.celsius}°C` :
            `${day.factors.temperature.fahrenheit}°F`;

        cardClone.querySelector('.precip-value').textContent = `${day.factors.precipitation}%`;

        cardClone.querySelector('.wind-value').textContent = useMetric ?
            `${day.factors.windSpeed.kmh} km/h` :
            `${day.factors.windSpeed.mph} mph`;

        cardClone.querySelector('.humidity-value').textContent = `${day.factors.humidity}%`;
        cardClone.querySelector('.uv-value').textContent = `UV: ~${day.factors.uvIndex} (est.)`;

        // Determine pollen level text
        let pollenText = "Low";
        if (day.factors.pollen > 100) {
            pollenText = "High";
        } else if (day.factors.pollen > 50) {
            pollenText = "Moderate";
        }
        cardClone.querySelector('.pollen-value').textContent = `Pollen: ${pollenText} (est.)`;

        // Analyze conditions for running and biking
        const regionData = standardData[regionName] || standardData["Mid-Latitude"];
        const ratings = analyzeConditions(day.factors, regionData);

        // Set running rating
        const runningRating = cardClone.querySelector('.running-rating');
        const runningText = runningRating.querySelector('.rating-text');
        const runningBar = runningRating.querySelector('.confidence-bar-fill');

        runningText.textContent = ratings.running.rating;
        runningText.className = 'rating-text ' + ratings.running.rating.toLowerCase();
        runningBar.className = 'confidence-bar-fill ' + ratings.running.rating.toLowerCase();
        runningBar.style.width = `${ratings.running.confidence}%`;
        runningRating.querySelector('.confidence-text').textContent = `${ratings.running.confidence}%`;

        // Set biking rating
        const bikingRating = cardClone.querySelector('.biking-rating');
        const bikingText = bikingRating.querySelector('.rating-text');
        const bikingBar = bikingRating.querySelector('.confidence-bar-fill');

        bikingText.textContent = ratings.biking.rating;
        bikingText.className = 'rating-text ' + ratings.biking.rating.toLowerCase();
        bikingBar.className = 'confidence-bar-fill ' + ratings.biking.rating.toLowerCase();
        bikingBar.style.width = `${ratings.biking.confidence}%`;
        bikingRating.querySelector('.confidence-text').textContent = `${ratings.biking.confidence}%`;

        // Add border color based on overall rating
        if (ratings.running.rating === 'Good' && ratings.biking.rating === 'Good') {
            card.style.borderLeft = '4px solid var(--good-color)';
        } else if (ratings.running.rating === 'Bad' || ratings.biking.rating === 'Bad') {
            card.style.borderLeft = '4px solid var(--bad-color)';
        } else {
            card.style.borderLeft = '4px solid var(--moderate-color)';
        }

        // Add the card to the container
        forecastContainer.appendChild(cardClone);
    });
}

// AI Assistant functionality
function initializeAssistant() {
    const chatMessages = document.getElementById('chat-messages');
    const userInput = document.getElementById('user-input');
    const sendButton = document.getElementById('send-button');

    // Add event listeners
    sendButton.addEventListener('click', () => handleUserMessage(userInput, chatMessages));
    userInput.addEventListener('keypress', function (e) {
        if (e.key === 'Enter') {
            handleUserMessage(userInput, chatMessages);
        }
    });
}

function handleUserMessage(inputElement, chatContainer) {
    const message = inputElement.value.trim();
    if (!message) return;

    // Add user message to chat
    addUserMessage(message, chatContainer);

    // Clear input
    inputElement.value = '';

    // Generate response
    setTimeout(() => {
        const response = generateAssistantResponse(message);
        addAssistantMessage(response, chatContainer);
    }, 800); // Small delay to simulate thinking
}

function addUserMessage(message, container = document.getElementById('chat-messages')) {
    const messageElement = document.createElement('div');
    messageElement.className = 'message user-message';
    messageElement.textContent = message;

    container.appendChild(messageElement);
    container.scrollTop = container.scrollHeight;
}

function addAssistantMessage(message, container = document.getElementById('chat-messages')) {
    const messageElement = document.createElement('div');
    messageElement.className = 'message assistant-message';
    messageElement.textContent = message;

    container.appendChild(messageElement);
    container.scrollTop = container.scrollHeight;
}

function analyzeConditions(factors, standardData) {
    // Analyze each factor
    const tempRating = analyzeTemperature(factors.temperature.celsius, standardData);
    const precipRating = analyzePrecipitation(factors.precipitation, standardData);
    const windRating = analyzeWindSpeed(factors.windSpeed.kmh, standardData);
    const humidityRating = analyzeHumidity(factors.humidity, standardData);
    const uvRating = analyzeUVIndex(factors.uvIndex, standardData);
    const pollenRating = analyzePollen(factors.pollen, standardData);

    // Calculate running rating
    const runningRatings = [tempRating, precipRating, windRating, humidityRating, uvRating, pollenRating];
    const runningResult = calculateOverallRating(runningRatings);

    // Biking is more sensitive to precipitation and wind
    const bikingRatings = [
        tempRating,
        getRatingValue(precipRating) * 1.5, // Weight precipitation higher
        getRatingValue(windRating) * 1.5,   // Weight wind higher
        getRatingValue(humidityRating),
        getRatingValue(uvRating),
        getRatingValue(pollenRating)
    ];
    const bikingResult = calculateOverallRating(bikingRatings);

    return {
        running: runningResult,
        biking: bikingResult
    };
}

function analyzeTemperature(celsius, stdData) {
    const good = stdData.temperature.good;
    const moderate = stdData.temperature.moderate;

    if (celsius >= good[0] && celsius <= good[1]) {
        return "Good";
    } else if (
        (Array.isArray(moderate) && celsius >= moderate[0] && celsius <= moderate[1]) || 
        (Array.isArray(moderate) && moderate.length > 2 && celsius >= moderate[2] && celsius <= moderate[3])
    ) {
        return "Moderate";
    } else {
        return "Bad";
    }
}

function analyzePrecipitation(precip, stdData) {
    const good = stdData.precipitation.good;
    const moderate = stdData.precipitation.moderate;

    if (precip <= good) {
        return "Good";
    } else if (precip <= moderate) {
        return "Moderate";
    } else {
        return "Bad";
    }
}

function analyzeWindSpeed(kmh, stdData) {
    const good = stdData.wind_speed.good;
    const moderate = stdData.wind_speed.moderate;

    if (kmh <= good) {
        return "Good";
    } else if (kmh <= moderate) {
        return "Moderate";
    } else {
        return "Bad";
    }
}

function analyzeHumidity(humidity, stdData) {
    const good = stdData.humidity.good;
    const moderate = stdData.humidity.moderate;

    if (humidity >= good[0] && humidity <= good[1]) {
        return "Good";
    } else if (humidity >= moderate[0] && humidity <= moderate[1]) {
        return "Moderate";
    } else {
        return "Bad";
    }
}

function analyzeUVIndex(uv, stdData) {
    const good = stdData.uv_index.good;
    const moderate = stdData.uv_index.moderate;

    if (uv <= good) {
        return "Good";
    } else if (uv <= moderate) {
        return "Moderate";
    } else {
        return "Bad";
    }
}

function analyzePollen(pollen, stdData) {
    const good = stdData.pollen.good;
    const moderate = stdData.pollen.moderate;

    if (pollen <= good) {
        return "Good";
    } else if (pollen <= moderate) {
        return "Moderate";
    } else {
        return "Bad";
    }
}

function getRatingValue(rating) {
    switch (rating) {
        case "Good": return 2;
        case "Moderate": return 1;
        case "Bad": return 0;
        default:
            if (typeof rating === 'number') return rating;
            return 1;
    }
}

function calculateOverallRating(ratings) {
    // Convert string ratings to numerical values if needed
    const values = ratings.map(rating => {
        if (typeof rating === 'string') {
            return getRatingValue(rating);
        }
        return rating;
    });

    // Calculate total
    const total = values.reduce((sum, val) => sum + val, 0);

    // Calculate maximum possible score (if all factors were "Good")
    const maxPossible = values.length * 2;

    // Calculate confidence percentage
    const percentage = (total / maxPossible) * 100;

    // Determine overall rating
    let rating;
    // Any Bad factor (0) caps the rating at Moderate; percentage unchanged
    if (percentage >= 75 && !values.includes(0)) {
        rating = \"Good\";
    } else if (percentage >= 40) {
        rating = "Moderate";
    } else {
        rating = "Bad";
    }

    return {
        rating: rating,
        confidence: Math.round(percentage)
    };
}

function generateAssistantResponse(message) {
    // If no forecast data available
    if (!currentForecast) {
        return "Please select a location on the map first, so I can provide specific advice for that area.";
    }

    // Extract relevant data
    const region = currentForecast.region;
    const forecast = currentForecast.data;

    // Get today's and tomorrow's forecast
    const today = forecast[0];
    const tomorrow = forecast[1];

    // Detect keywords in the message
    const lowerMessage = message.toLowerCase();

    // Location-specific response
    if (lowerMessage.includes('location') || lowerMessage.includes('region') || lowerMessage.includes('where')) {
        return `You've selected a location in the ${region} region. This is a ${getRegionDescription(region)} area.`;
    }

    // Best day question
    if (lowerMessage.includes('best day') || lowerMessage.includes('when should')) {
        const bestDay = findBestDay(forecast, lowerMessage.includes('run'), lowerMessage.includes('bike'));
        return bestDay;
    }

    // Equipment questions
    if (lowerMessage.includes('wear') || lowerMessage.includes('clothes') || lowerMessage.includes('equipment')) {
        return getEquipmentAdvice(today, region);
    }

    // Time of day questions
    if (lowerMessage.includes('time of day') || lowerMessage.includes('when') || lowerMessage.includes('morning') || 
            lowerMessage.includes('evening')) {
        return getBestTimeAdvice(today, region);
    }

    // Rain questions
    if (lowerMessage.includes('rain') || lowerMessage.includes('precipitation') || lowerMessage.includes('wet')) {
        return getRainAdvice(forecast);
    }

    // Temperature questions
    if (lowerMessage.includes('temperature') || lowerMessage.includes('hot') || lowerMessage.includes('cold')) {
        return getTemperatureAdvice(today, tomorrow, region);
    }

    // Running specific
    if (lowerMessage.includes('run') || lowerMessage.includes('running') || lowerMessage.includes('jog')) {
        return getRunningAdvice(today, region);
    }

    // Biking specific
    if (lowerMessage.includes('bike') || lowerMessage.includes('biking') || lowerMessage.includes('cycling')) {
        return getBikingAdvice(today, region);
    }

    // General forecast
    if (lowerMessage.includes('forecast') || lowerMessage.includes('weather')) {
        return getTodayForecastSummary(today);
    }

    // Default response
    return getGeneralAdvice(today, region);
}

// Helper functions for AI responses
function findBestDay(forecast, isRunning, isBiking) {
    let bestDayIndex = 0;
    let bestScore = 0;

    forecast.forEach((day, index) => {
        // Get the analyzed conditions
        const regionData = standardData[currentForecast.region];
        const conditions = analyzeConditions(day.factors, regionData);

        // Get rating based on activity
        const rating = isRunning ?
            (isBiking ? (conditions.running.confidence + conditions.biking.confidence) / 2 : conditions.running.confidence) :
            (isBiking ? conditions.biking.confidence : (conditions.running.confidence + conditions.biking.confidence) / 2);

        if (rating > bestScore) {
            bestScore = rating;
            bestDayIndex = index;
        }
    });

    const bestDay = forecast[bestDayIndex];
    const date = bestDay.date.toLocaleDateString('en-US', {
        weekday: 'long'
    });

    const activity = isRunning && isBiking ? 'running and biking' :
        isRunning ? 'running' :
        isBiking ? 'biking' : 'outdoor activities';

    return `Based on the forecast, ${date} looks like the best day for ${activity} with ${bestDay.factors.temperature.celsius}°C, ${bestDay.factors.precipitation}% chance of precipitation, and wind speed of ${bestDay.factors.windSpeed.kmh} km/h.`;
}

function getEquipmentAdvice(forecast, region) {
    const temp = forecast.factors.temperature.celsius;
    const precipitation = forecast.factors.precipitation;
    const uvIndex = forecast.factors.uvIndex;
    const windSpeed = forecast.factors.windSpeed.kmh;

    let advice = "Based on the current forecast, I recommend: ";

    // Temperature based clothing
    if (temp < 5) {
        advice +=
            "Thermal base layers, winter running tights, a windproof jacket, hat, gloves, and wool socks. ";
    } else if (temp < 10) {
        advice += "Long-sleeved thermal top, running tights, light gloves, and a headband to cover your ears. ";
    } else if (temp < 15) {
        advice += "Light long-sleeved top, running pants or capris. ";
    } else if (temp < 20) {
        advice += "Short-sleeved shirt, shorts or light pants depending on your personal preference. ";
    } else if (temp < 25) {
        advice += "Lightweight, breathable clothing - shorts and a technical t-shirt or tank top. ";
    } else {
        advice += "Minimal, light-colored and breathable clothing. Consider a mesh singlet and shorts. ";
    }

    // Rain protection
    if (precipitation > 40) {
        advice += "A waterproof jacket is essential as there's a good chance of rain. ";
    } else if (precipitation > 20) {
        advice += "Pack a light water-resistant jacket just in case. ";
    }

    // UV protection
    if (uvIndex > 5) {
        advice += "Don't forget sunscreen, sunglasses, and consider a cap for sun protection. ";
    }

    // Wind protection
    if (windSpeed > 20) {
        advice += "A windproof outer layer would be beneficial due to the strong winds. ";
    }

    return advice;
}

function getBestTimeAdvice(forecast, region) {
    const temp = forecast.factors.temperature.celsius;

    if (region === "Equatorial") {
        return "In equatorial regions, early morning (5-8 AM) or evening (after 5 PM) are typically the best times to exercise to avoid the heat and peak UV radiation. The temperature tends to be more moderate during these times.";
    } else if (region === "Mid-Latitude") {
        if (temp > 25) {
            return "With today's higher temperatures, early morning (6-9 AM) or early evening (after 5 PM) would be ideal to avoid the midday heat.";
        } else if (temp < 10) {
            return "Given the cooler temperatures, midday (10 AM - 2 PM) would be the warmest and most comfortable time for outdoor activities.";
        } else {
            return "Today's temperatures are quite comfortable, so any time between 8 AM and 6 PM should be pleasant for outdoor activities.";
        }
    } else { // Polar
        return "In polar regions, the middle of the day is usually best as it offers the warmest temperatures and best visibility. Plan your activities between 10 AM and 3 PM if possible.";
    }
}

function getRainAdvice(forecast) {
    // Count days with significant rain chance
    const rainyDays = forecast.filter(day => day.factors.precipitation > 30).length;

    if (rainyDays === 0) {
        return "Good news! The forecast doesn't show any significant chance of rain for the next 7 days. It's an excellent week for outdoor activities.";
    } else if (rainyDays <= 2) {
        const dryDays = forecast.filter(day => day.factors.precipitation <= 20)
            .map(day => day.date.toLocaleDateString('en-US', {
                weekday: 'long'
            }));

        return `There are a few days with some rain in the forecast. For the best conditions, I'd recommend planning your activities on ${dryDays.join(', ')}, when precipitation chances are lowest.`;
    } else {
        const leastRainyDay = forecast.reduce((prev, current) =>
            (prev.factors.precipitation < current.factors.precipitation) ? prev : current);

        const day = leastRainyDay.date.toLocaleDateString('en-US', {
            weekday: 'long'
        });

        return `It looks like a rainy week ahead. ${day} appears to be your best bet with only ${leastRainyDay.factors.precipitation}% chance of precipitation. Consider waterproof gear or indoor alternatives this week.`;
    }
}

function getTemperatureAdvice(today, tomorrow, region) {
    const tempToday = today.factors.temperature.celsius;
    const tempTomorrow = tomorrow.factors.temperature.celsius;
    const diff = tempTomorrow - tempToday;

    let advice = `The current temperature is ${tempToday}°C. `;

    if (Math.abs(diff) > 5) {
        advice += diff > 0 ?
            `Tomorrow will be significantly warmer at ${tempTomorrow}°C. ` :
            `Tomorrow will be significantly cooler at ${tempTomorrow}°C. `;
    }

    if (region === "Equatorial") {
        if (tempToday > 30) {
            advice +=
                "This is quite hot for exercise. Stay well-hydrated, wear lightweight clothing, and try to avoid the hottest parts of the day.";
        } else if (tempToday > 25) {
            advice +=
                "This is warm but manageable. Stay hydrated and consider exercising in the early morning or evening.";
        } else {
            advice += "This is quite comfortable for the equatorial region. Enjoy your outdoor activities!";
        }
    } else if (region === "Mid-Latitude") {
        if (tempToday > 25) {
            advice += "This is on the warmer side. Consider light clothing and proper hydration.";
        } else if (tempToday < 10) {
            advice +=
                "This is relatively cool. Layering is recommended so you can adjust as your body warms up.";
        } else {
            advice += "This is an ideal temperature range for most outdoor activities!";
        }
    } else { // Polar
        if (tempToday > 10) {
            advice += "This is quite mild for a polar region - a great opportunity for outdoor activities!";
        } else if (tempToday > 0) {
            advice +=
                "This is cool but manageable with proper clothing. Dress in layers and protect your extremities.";
        } else {
            advice +=
                "This is cold and requires proper cold-weather gear. Make sure to cover all exposed skin and consider shorter workout sessions.";
        }
    }

    return advice;
}

function getRunningAdvice(forecast, region) {
    const temp = forecast.factors.temperature.celsius;
    const humidity = forecast.factors.humidity;
    const precipitation = forecast.factors.precipitation;
    const wind = forecast.factors.windSpeed.kmh;

    if (temp > 30 && humidity > 70) {
        return "Today's combination of high temperature and humidity creates challenging conditions for running. Consider a shorter, easier run, stay well-hydrated, and watch for signs of heat stress. Early morning would be the best time.";
    }

    if (precipitation > 50) {
        return "There's a good chance of rain today. If you're comfortable running in the rain, wear moisture-wicking clothing (not cotton), a hat with a brim, and be extra cautious of slippery surfaces. Alternatively, consider an indoor workout.";
    }

    if (wind > 25) {
        return "It's quite windy today. For your run, try to plan a route where you'll have the wind at your back on the return leg. Running into a strong headwind can be exhausting and affect your pacing.";
    }

    // Region-specific advice
    if (region === "Equatorial") {
        return "For running in this equatorial climate, focus on staying hydrated and protected from the sun. Early morning runs are generally best to avoid heat and humidity. Consider routes with shade when possible.";
    } else if (region === "Mid-Latitude") {
        if (temp < 5) {
            return "It's quite cold for running today. Dress in layers that you can remove as you warm up, and don't forget gloves and a hat as extremities get cold first. A longer warm-up is also recommended.";
        } else {
            return "Today offers favorable running conditions in this mid-latitude region. It's a good day to stick to your regular training plan.";
        }
    } else { // Polar
        return "Running in polar regions requires special attention to clothing and terrain. Dress in multiple layers, protect your face and extremities from the cold, and be cautious of icy patches on your route.";
    }
}

function getBikingAdvice(forecast, region) {
    const temp = forecast.factors.temperature.celsius;
    const precipitation = forecast.factors.precipitation;
    const wind = forecast.factors.windSpeed.kmh;

    if (precipitation > 30) {
        return "The chance of rain today makes biking more challenging. If you decide to ride, fenders will help keep road spray to a minimum, and be sure to bring a waterproof jacket. Remember that wet roads reduce traction and increase braking distance.";
    }

    if (wind > 20) {
        return "It's quite windy today, which can make cycling challenging and affect your energy expenditure significantly. Consider a route that minimizes crosswinds, and be aware that gusts can affect stability, especially on lightweight bikes.";
    }

    // Region-specific advice
    if (region === "Equatorial") {
        return "For cycling in this equatorial climate, early morning rides before the heat builds up are ideal. Stay well-hydrated, use sunscreen, and consider a slightly slower pace than usual to account for the heat.";
    } else if (region === "Mid-Latitude") {
        if (temp < 5) {
            return "Cold-weather cycling requires proper gear: thermal layers, full-finger gloves, shoe covers, and consider a face mask or balaclava. Remember that windchill is amplified when cycling due to the speed.";
        } else if (temp > 25) {
            return "For cycling in hot mid-latitude weather, try to ride during cooler parts of the day. Stay well-hydrated, use sunscreen, and consider a more moderate pace. Lightweight, breathable clothing will help manage heat, and don't forget electrolyte replacement for longer rides.";
        } else {
            return "Today offers favorable cycling conditions in this mid-latitude region. It's a good day to enjoy your ride with standard precautions.";
        }
    } else { // Polar
        return "Cycling in polar regions presents unique challenges. Layered clothing is essential, with special attention to extremities. Fat bikes may be necessary for snow conditions, and be aware that cold temperatures can affect tire pressure and battery life of electronic devices.";
    }
}
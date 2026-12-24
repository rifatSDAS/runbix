/**
 * API client for RunBiX application
 * Makes requests to the Flask backend
 */

// Base API URL - adjust for production
const BASE_URL = process.env.NODE_ENV === 'production'
  ? '/api'
  : 'http://localhost:5000/api';

/**
 * Default fetch options
 */
const DEFAULT_OPTIONS = {
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json'
  }
};

/**
 * Enhanced fetch function with error handling
 * @param {string} url - API endpoint URL
 * @param {Object} options - Fetch options
 * @returns {Promise<Object>} - Response data
 */
async function fetchWithErrorHandling(url, options = {}) {
  try {
    const response = await fetch(url, {
      ...DEFAULT_OPTIONS,
      ...options
    });
    
    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`API returned ${response.status}: ${errorText}`);
    }
    
    return await response.json();
  } catch (error) {
    console.error(`Error fetching from ${url}:`, error);
    throw error;
  }
}

/**
 * Get current weather for a location
 * @param {number} lat - Latitude
 * @param {number} lng - Longitude
 * @returns {Promise<Object>} - Weather data
 */
export async function getCurrentWeather(lat, lng) {
  const url = `${BASE_URL}/weather/current?lat=${lat}&lon=${lng}`;
  return fetchWithErrorHandling(url);
}

/**
 * Get weather forecast with running/biking ratings
 * @param {number} lat - Latitude
 * @param {number} lng - Longitude
 * @returns {Promise<Object>} - Forecast data
 */
// export async function getWeatherForecast(lat, lng) {
//   const url = `${BASE_URL}/weather/forecast?lat=${lat}&lon=${lng}`;
//   return fetchWithErrorHandling(url);
// }

export async function getWeatherForecast(lat, lng) {
  // Ensure lat and lng are valid numbers
  const numLat = parseFloat(lat);
  const numLng = parseFloat(lng);
  
  if (isNaN(numLat) || isNaN(numLng)) {
    throw new Error('Invalid coordinates: lat and lng must be numbers');
  }
  
  const url = `${BASE_URL}/weather/forecast?lat=${numLat}&lon=${numLng}`;
  return fetchWithErrorHandling(url);
}

/**
 * Get 3-hourly forecast data for a location (OpenWeatherMap free plan)
 * @param {number} lat - Latitude
 * @param {number} lng - Longitude
 * @returns {Promise<Object>} - 3-hourly forecast data
 */
export async function getHourlyForecast(lat, lng) {
  // Ensure lat and lng are valid numbers
  const numLat = parseFloat(lat);
  const numLng = parseFloat(lng);
  
  if (isNaN(numLat) || isNaN(numLng)) {
    throw new Error('Invalid coordinates: lat and lng must be numbers');
  }
  
  const url = `${BASE_URL}/weather/hourly?lat=${numLat}&lon=${numLng}`;
  return fetchWithErrorHandling(url);
}

/**
 * Chat with the AI assistant
 * @param {string} message - User message
 * @param {Object} locationInfo - Current location information
 * @param {Array} forecastData - Weather forecast data
 * @returns {Promise<Object>} - AI response
 */
export async function chatWithAssistant(message, locationInfo = null, forecastData = [], context = null) {
  const url = `${BASE_URL}/assistant/chat`;
  
  return fetchWithErrorHandling(url, {
    method: 'POST',
    body: JSON.stringify({
      message,
      location: locationInfo,
      forecast: forecastData,
      context
    })
  });
}

/**
 * Get region information based on latitude
 * @param {number} lat - Latitude
 * @returns {Promise<Object>} - Region information
 */
export async function getRegionInfo(lat) {
  const url = `${BASE_URL}/region?lat=${lat}`;
  return fetchWithErrorHandling(url);
}

// /**
//  * Get hourly forecast data for a location
//  * @param {number} lat - Latitude
//  * @param {number} lng - Longitude
//  * @returns {Promise<Object>} - Hourly forecast data
//  */
// export async function getHourlyForecast(lat, lng) {
//   const url = `${BASE_URL}/weather/hourly?lat=${lat}&lon=${lng}`;
//   return fetchWithErrorHandling(url);
// }

/**
 * Get astronomical data for a location
 * @param {number} lat - Latitude
 * @param {number} lng - Longitude
 * @returns {Promise<Object>} - Astronomical data
 */
export async function getAstronomicalData(lat, lng) {
  const url = `${BASE_URL}/astronomy?lat=${lat}&lon=${lng}`;
  return fetchWithErrorHandling(url);
}

/**
 * AI-powered route planning from natural language
 * @param {string} message - Natural language route request
 * @param {Object} locationInfo - Current location information with lat/lon
 * @param {Array} forecastData - Weather forecast data
 * @returns {Promise<Object>} - Parsed route parameters and suggestions
 */
export async function aiPlanRoute(message, locationInfo = null, forecastData = []) {
  const url = `${BASE_URL}/routing/ai-plan`;
  
  return fetchWithErrorHandling(url, {
    method: 'POST',
    body: JSON.stringify({
      message,
      location: locationInfo,
      forecast: forecastData
    })
  });
}
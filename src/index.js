//** Basic Imports and Initialization Functions */
// Import styles
import './styles/app.css';

// Import custom fullscreen control
import './components/map/CustomFullscreenControl.css';
import { CustomFullscreenControl } from './components/map/CustomFullscreenControl';

// Import Leaflet
import L from 'leaflet';

// Import API client
// import { getCurrentWeather, getWeatherForecast, chatWithAssistant, getRegionInfo } from './utils/apiClient';
import { getCurrentWeather, getWeatherForecast, getHourlyForecast, chatWithAssistant, getRegionInfo } from './utils/apiClient';

// Import mock data utility for fallback
import { createDemoForecast, getMockAssistantResponse } from './utils/mockData';

// Import routing component
import { RoutePlanner } from './components/routing/RoutePlanner';
import { isPickingRoutePoint } from './components/routing/aiStart';

// Fix Leaflet default icon issue
import icon from 'leaflet/dist/images/marker-icon.png';
import iconShadow from 'leaflet/dist/images/marker-shadow.png';

// Dynamically load CSS to avoid webpack processing issues
function loadCSS(url) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = url;
  document.head.appendChild(link);
}

// Add Leaflet and plugin CSS
document.addEventListener('DOMContentLoaded', () => {
  loadCSS('https://unpkg.com/leaflet@1.9.4/dist/leaflet.css');
  loadCSS('https://unpkg.com/leaflet-draw@1.0.4/dist/leaflet.draw.css');
  loadCSS('https://unpkg.com/leaflet-search@3.0.5/dist/leaflet-search.min.css');
});

// Import Leaflet plugins after loading the CSS
import 'leaflet-draw';
import 'leaflet-search';


//** Global Variables and Core Initialization Functions */
//** Global Variables and Initialization */
// Fix Leaflet default icon
let DefaultIcon = L.icon({
  iconUrl: icon,
  shadowUrl: iconShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});
L.Marker.prototype.options.icon = DefaultIcon;

// Global state
// let map;
// Declare map variable at the top level
let map = null;

// Declare other global variables
let drawnItems;
let currentLocationInfo = null;
let currentForecast = null;

// Expose to window for AI route planning
window.currentLocationInfo = null;
window.currentForecast = null;
let useMetric = true; // true for Celsius/km, false for Fahrenheit/miles
let activeWeatherLayer = null;
// let activeLegend = null;
let activeWeatherLayers = new Set(); // Track active weather layers
let legendContainer = null; // Single container for all legends
let routePlanner = null; // Routing planner instance

// Make sure the app is only initialized once when the document is ready
let appInitialized = false;
document.addEventListener("DOMContentLoaded", () => {
  if (!appInitialized) {
    initializeApp();
    appInitialized = true;
  }
});

// Initialize on page load
document.addEventListener("DOMContentLoaded", () => {
  initializeApp();
});

function initializeApp() {
  // Initialize map only if it doesn't exist
  if (!map) {
    initMap();
  }

  // Initialize both toggles to metric (unchecked state)
  const hourlyToggle = document.getElementById("hourly-unit-toggle");
  const forecastToggle = document.getElementById("forecast-unit-toggle");
  const hourlyDisplay = document.getElementById("hourly-unit-display");
  const forecastDisplay = document.getElementById("forecast-unit-display");
  
  if (hourlyToggle && hourlyDisplay) {
      hourlyToggle.checked = false; // Start with metric
      hourlyDisplay.textContent = '°C & km/h';
  }
  
  if (forecastToggle && forecastDisplay) {
      forecastToggle.checked = false; // Start with metric
      forecastDisplay.textContent = '°C & km/h';
  }

  // Setup event listeners
  setupEventListeners();

  // Initialize tabs if using them
  initializeTabs();

  console.log("RunBiX application initialized successfully");
}

function initializeTabs() {
  const tabs = document.querySelectorAll(".tab");
  if (!tabs.length) return;

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const tabId = tab.getAttribute("data-tab");

      // Remove active class from all tabs and contents
      document
        .querySelectorAll(".tab")
        .forEach((t) => t.classList.remove("active"));
      document
        .querySelectorAll(".tab-content")
        .forEach((content) => content.classList.remove("active"));

      // Add active class to clicked tab and corresponding content
      tab.classList.add("active");
      document.getElementById(`${tabId}-tab`)?.classList.add("active");
    });
  });
}

//** Map Initialization Functions */
//** Map Initialization */

function initMap() {

  // Check if map is already initialized
  if (map !== null) {
    // If map exists, remove it first
    map.remove();
    map = null;
  }

  // Check if the map container exists
  const mapContainer = document.getElementById('map');
  if (!mapContainer) {
    console.error('Map container element not found');
    return;
  }

  // Create map with fullscreen option and custom control order
  map = L.map('map', {
    zoomControl: false, // Disable default zoom control
  }).setView([20, 50], 3);

  // Add custom fullscreen control
  const fullscreenControl = new CustomFullscreenControl(map, {
      position: 'topleft',
      title: 'Enter Fullscreen',
      fullscreenTitle: 'Exit Fullscreen'
  });

  // Add zoom control after fullscreen (so it appears after fullscreen button)
  L.control.zoom({
    position: 'topleft'
  }).addTo(map);

  // Create basemap layers
  const baseMaps = {
    "OpenStreetMap": L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19
    }),
    "Satellite": L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Imagery &copy; Esri',
      maxZoom: 19
    }),
    // ESRI World Topo Map (Recommended)
    "Terrain (ESRI Topo)": L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Tiles &copy; Esri &mdash; Sources: GEBCO, NOAA, CHS, OSU, UNH, CSUMB, National Geographic, DeLorme, NAVTEQ, and Esri',
      maxZoom: 19
    }),
    // OpenTopoMap (Open source alternative)
    "OpenTopoMap": L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
      attribution: 'Map data: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, <a href="http://viewfinderpanoramas.org">SRTM</a> | Map style: &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/">CC-BY-SA</a>)',
      maxZoom: 17
    }),
    // CartoDB Positron with terrain data
    "Light Terrain": L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
      subdomains: 'abcd',
      maxZoom: 20
    })
  };

  // Add the default basemap
  baseMaps["OpenStreetMap"].addTo(map);

  // Initialize FeatureGroup for drawn items
  drawnItems = new L.FeatureGroup();
  map.addLayer(drawnItems);

  // Initialize Draw control
  const drawControl = new L.Control.Draw({
    draw: {
      polyline: {
        shapeOptions: {
          color: '#3498db',
          weight: 5,
        },
      },
      polygon: false,
      circle: false,
      rectangle: false,
      circlemarker: false,
      marker: true,
    },
    edit: {
      featureGroup: drawnItems,
      remove: true,
    },
  });
  map.addControl(drawControl);

  // Add search control
  addSearchControl();

  // Initialize routing planner
  initRoutingPlanner();

  // Get weather layers
  const overlayMaps = initWeatherLayers();

  // // Add single layer control to map with both basemaps and weather layers
  // L.control.layers(baseMaps, overlayMaps, {
  //   position: 'topright',
  //   collapsed: true
  // }).addTo(map);
  // Replace the layer control section with:
  // Add two separate layer controls with custom titles
  const baseLayerControl = L.control.layers(baseMaps, null, {
    position: 'topright',
    collapsed: true
  }).addTo(map);

  const weatherLayerControl = L.control.layers(null, overlayMaps, {
    position: 'topright',
    collapsed: true
  }).addTo(map);

  // Add custom titles to the layer controls
  baseLayerControl.getContainer().querySelector('.leaflet-control-layers-list').insertAdjacentHTML('afterbegin',
    '<div style="font-weight: bold; margin-bottom: 8px; padding-bottom: 5px; border-bottom: 1px solid #ccc; color: #333;">Base Maps</div>'
  );

  weatherLayerControl.getContainer().querySelector('.leaflet-control-layers-list').insertAdjacentHTML('afterbegin',
    '<div style="font-weight: bold; margin-bottom: 8px; padding-bottom: 5px; border-bottom: 1px solid #ccc; color: #333;">Weather Layers</div>'
  );

  // Fix: Ensure weather overlays maintain proper z-index when base layer changes
  map.on('baselayerchange', function(e) {
    // Re-apply z-index to all active weather overlay layers
    map.eachLayer(function(layer) {
      // Check if this is a weather overlay layer (by checking if it's a TileLayer with our API path)
      if (layer instanceof L.TileLayer && layer._url && layer._url.includes('/api/weather/tile/')) {
        // Force the overlay to be on top by setting a higher z-index
        if (layer.options.zIndex === undefined) {
          layer.setZIndex(1000);
        }
      }
    });
  });

  // Event Listeners for map
  map.on('click', function (e) {
    // A click that picks a route point must not change the selected location.
    if (isPickingRoutePoint(map)) return;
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

  map.on('overlayadd', function(e) {
    const weatherLayerNames = ['Temperature', 'Clouds', 'Precipitation', 'Wind Speed', 'Pressure'];
    if (weatherLayerNames.includes(e.name)) {
      showLegend(e.name);
    }
  });

  map.on('overlayremove', function(e) {
    const weatherLayerNames = ['Temperature', 'Clouds', 'Precipitation', 'Wind Speed', 'Pressure'];
    if (weatherLayerNames.includes(e.name)) {
      hideLegend(e.name);
    }
  });
}

//** Routing Planner Initialization */
function initRoutingPlanner() {
  try {
    // Initialize routing planner
    routePlanner = new RoutePlanner(map, null);
    
    // Add routing toggle button to map
    const RoutingControl = L.Control.extend({
      options: {
        position: 'topleft'
      },
      
      onAdd: function(map) {
        const container = L.DomUtil.create('div', 'leaflet-bar leaflet-control');
        const button = L.DomUtil.create('a', 'leaflet-control-layers-toggle', container);
        button.innerHTML = '�';
        button.title = 'Route Planner';
        button.href = '#';
        button.style.fontSize = '20px';
        button.style.lineHeight = '26px';
        button.style.textAlign = 'center';
        
        L.DomEvent.on(button, 'click', function(e) {
          L.DomEvent.stopPropagation(e);
          L.DomEvent.preventDefault(e);
          routePlanner.togglePanel();
          button.classList.toggle('active');
        });
        
        return container;
      }
    });
    
    new RoutingControl().addTo(map);
    
    console.log('Routing planner initialized');
  } catch (error) {
    console.error('Failed to initialize routing planner:', error);
  }
}

//** Map Helper Functions */
function addSearchControl() {
  try {
    // Check if L.Control.Search is available
    if (typeof L.Control.Search === "function") {
      const searchControl = new L.Control.Search({
        url: "https://nominatim.openstreetmap.org/search?format=json&q={s}",
        jsonpParam: "json_callback",
        propertyName: "display_name",
        propertyLoc: ["lat", "lon"],
        marker: L.circleMarker([0, 0], {
          radius: 8,
          color: "#3498db",
          fillColor: "#3498db",
          fillOpacity: 0.8,
        }),
        autoCollapse: true,
        autoType: false,
        minLength: 2,
        moveToLocation: function (latlng, title, map) {
          map.setView(latlng, 10);
          updateLocationInfo(latlng.lat, latlng.lng);
        },
      });
      map.addControl(searchControl);
      console.log("Leaflet search plugin initialized");
    } else {
      // Dynamically load Leaflet.Search if not available
      const script = document.createElement("script");
      script.src =
        "https://unpkg.com/leaflet-search@3.0.5/dist/leaflet-search.src.js";
      script.onload = () => {
        if (typeof L.Control.Search === "function") {
          const searchControl = new L.Control.Search({
            url: "https://nominatim.openstreetmap.org/search?format=json&q={s}",
            jsonpParam: "json_callback",
            propertyName: "display_name",
            propertyLoc: ["lat", "lon"],
            marker: L.circleMarker([0, 0], { radius: 8 }),
            autoCollapse: true,
            autoType: false,
            minLength: 2,
            moveToLocation: function (latlng, title, map) {
              map.setView(latlng, 10);
              updateLocationInfo(latlng.lat, latlng.lng);
            },
          });
          map.addControl(searchControl);
          console.log("Leaflet search plugin loaded dynamically");
        }
      };
      document.head.appendChild(script);
      console.log("Attempting to load Leaflet search plugin dynamically");
    }
  } catch (error) {
    console.warn("Could not initialize Leaflet search plugin:", error);
  }
}

function initWeatherLayers() {
  // Make sure map exists before proceeding
  if (!map) {
    console.error('Map not initialized');
    return {};
  }

  // Get API key from environment or from the backend
  // NEVER expose API keys directly in client-side code
  const getWeatherLayer = (name, code) => {
    // Use a proxy endpoint through our backend to avoid exposing the API key
    const url = `/api/weather/tile/${code}/{z}/{x}/{y}`;
    
    return L.tileLayer(url, {
      attribution: '&copy; <a href="https://openweathermap.org/">OpenWeatherMap</a>',
      maxZoom: 19,
      opacity: 0.7,
      zIndex: 1000,  // Ensure weather layers are always on top of base maps
      pane: 'overlayPane'  // Use the overlay pane to ensure proper layering
    });
  };
  
  // Define weather layer types
  const weatherLayerTypes = {
    'Temperature': 'temp_new',
    'Clouds': 'clouds_new',
    'Precipitation': 'precipitation_new',
    'Wind Speed': 'wind_new',
    'Pressure': 'pressure_new'
  };
  
  // Create overlay maps object
  const overlayMaps = {};
  
  // Create each layer
  for (const [name, code] of Object.entries(weatherLayerTypes)) {
    overlayMaps[name] = getWeatherLayer(name, code);
  }
  
  // Return the overlay maps to be used in the combined layer control
  return overlayMaps;
}

function showLegend(layerName) {
  // Add layer to active set
  activeWeatherLayers.add(layerName);
  
  // Update the combined legend
  updateCombinedLegend();
}

function hideLegend(layerName) {
  // Remove layer from active set
  activeWeatherLayers.delete(layerName);
  
  // Update the combined legend
  updateCombinedLegend();
}

function updateCombinedLegend() {
  // Remove existing legend if any
  if (legendContainer) {
    map.removeControl(legendContainer);
    legendContainer = null;
  }
  
  // If no active weather layers, don't show legend
  if (activeWeatherLayers.size === 0) {
    return;
  }
  
  // Create combined legend
  legendContainer = L.control({ position: 'bottomleft' });
  
  legendContainer.onAdd = function (map) {
    const div = L.DomUtil.create('div', 'legend');
    
    // Add title
    div.innerHTML = '<h4>Weather Layers</h4>';
    
    // Add legend for each active layer
    activeWeatherLayers.forEach(layerName => {
      const info = getLegendInfo(layerName);
      if (info) {
        div.innerHTML += `
          <div class="legend-item">
            <h5>${info.name} (${info.units})</h5>
            <div class="gradient" style="background: linear-gradient(to right, ${info.gradient.join(', ')})"></div>
            <div class="labels">
              <span>${info.minValue}</span>
              <span>${info.maxValue} ${info.units}</span>
            </div>
          </div>
        `;
      }
    });
    
    return div;
  };
  
  legendContainer.addTo(map);
}

function getLegendInfo(layerName) {
  // Define legend data for layers (moved from showLegend)
  const legendInfo = {
    'Temperature': {
      name: 'Temperature',
      units: '°C',
      minValue: -40,
      maxValue: 40,
      gradient: ['#8257DB', '#20C4E8', '#23DDDD', '#C2FF28', '#FFF028', '#FC8014']
    },
    'Clouds': {
      name: 'Cloud Coverage',
      units: '%',
      minValue: 0,
      maxValue: 100,
      gradient: ['rgba(255,255,255,0)', '#FFFFFF']
    },
    'Precipitation': {
      name: 'Precipitation',
      units: 'mm',
      minValue: 0,
      maxValue: 50,
      gradient: [
        "rgba(239, 239, 245, 0.05)", // Changed from 0 to 0.1 to avoid invisible start
        "rgba(195, 195, 206, 0.2)",
        "rgba(150, 150, 170, 0.3)",
        "rgba(120, 120, 190, 0.4)",
        "rgba(110, 110, 205, 0.6)",
        "rgba(80, 80, 225, 0.8)",
        "rgba(20, 20, 255, 1.0)"
      ]
    },
    'Wind Speed': {
      name: 'Wind Speed',
      units: 'm/s',
      minValue: 0,
      maxValue: 30,
      gradient: ['rgba(244, 238, 238, 0.05)', '#EECECC', '#B364BC', '#3F213B', '#744CAC', '#4600AF']
    },
    'Pressure': {
      name: 'Pressure',
      units: 'hPa',
      minValue: 950,
      maxValue: 1050,
      gradient: ['#4BD0D6', '#8DE7C7', '#B0F720', '#F0B800', '#FB5515', '#F3363B']
    }
  };
  
  return legendInfo[layerName];
}

//** Event Listeners and UI Controls */
//** Event Listeners and UI Control */
// Update setupEventListeners function
function setupEventListeners() {
  // Separate event listeners for each unit toggle
  const hourlyUnitToggle = document.getElementById("hourly-unit-toggle");
  const forecastUnitToggle = document.getElementById("forecast-unit-toggle");

  if (hourlyUnitToggle) {
      hourlyUnitToggle.addEventListener('change', () => handleUnitToggle('hourly'));
  }

  if (forecastUnitToggle) {
      forecastUnitToggle.addEventListener('change', () => handleUnitToggle('forecast'));
  }

  // Assistant input handling
  const userInput = document.getElementById("user-input");
  const sendButton = document.getElementById("send-button");

  if (userInput && sendButton) {
      sendButton.addEventListener("click", () => {
          handleAssistantMessage(userInput.value);
      });

      userInput.addEventListener("keypress", (e) => {
          if (e.key === "Enter") {
              handleAssistantMessage(userInput.value);
          }
      });
  }
  
  // Panel toggle for hourly, forecast and assistant
  const hourlyToggle = document.getElementById('hourly-toggle');
  const forecastToggle = document.getElementById('forecast-toggle');
  const assistantToggle = document.getElementById('assistant-toggle');
  
  if (hourlyToggle && forecastToggle && assistantToggle) {
      hourlyToggle.addEventListener('click', togglePanels);
      forecastToggle.addEventListener('click', togglePanels);
      assistantToggle.addEventListener('click', togglePanels);
  }
}

// Update togglePanels to refresh current weather display when switching tabs
function togglePanels(event) {
  const hourlyToggle = document.getElementById('hourly-toggle');
  const forecastToggle = document.getElementById('forecast-toggle');
  const assistantToggle = document.getElementById('assistant-toggle');
  const hourlyPanel = document.getElementById('hourly-panel');
  const forecastPanel = document.getElementById('forecast-panel');
  const assistantPanel = document.getElementById('assistant-panel');
  
  // Remove active class from all buttons and panels
  [hourlyToggle, forecastToggle, assistantToggle].forEach(btn => btn.classList.remove('active'));
  [hourlyPanel, forecastPanel, assistantPanel].forEach(panel => panel.classList.remove('active'));
  
  // Add active class to clicked button and corresponding panel
  if (event.currentTarget === hourlyToggle) {
      hourlyToggle.classList.add('active');
      hourlyPanel.classList.add('active');
  } else if (event.currentTarget === forecastToggle) {
      forecastToggle.classList.add('active');
      forecastPanel.classList.add('active');
  } else if (event.currentTarget === assistantToggle) {
      assistantToggle.classList.add('active');
      assistantPanel.classList.add('active');
  }
  
  // Update current weather display to match the new active tab's unit setting
  updateEmbeddedWeatherUnits();
}

// Update handleUnitToggle function to always update embedded weather
function handleUnitToggle(tabType) {
  let useMetricForTab;
  
  if (tabType === 'hourly') {
      const hourlyToggle = document.getElementById("hourly-unit-toggle");
      const hourlyDisplay = document.getElementById("hourly-unit-display");
      
      useMetricForTab = !hourlyToggle.checked;
      hourlyDisplay.textContent = useMetricForTab ? '°C & km/h' : '°F & mph';
      
      // Update hourly cards only
      updateHourlyCards(useMetricForTab);
      
  } else if (tabType === 'forecast') {
      const forecastToggle = document.getElementById("forecast-unit-toggle");
      const forecastDisplay = document.getElementById("forecast-unit-display");
      
      useMetricForTab = !forecastToggle.checked;
      forecastDisplay.textContent = useMetricForTab ? '°C & km/h' : '°F & mph';
      
      // Update forecast cards only
      updateForecastCards(useMetricForTab);
  }
  
  // Always update embedded weather when any toggle changes
  updateEmbeddedWeatherUnits();
}

// Separate function to update hourly cards
function updateHourlyCards(useMetric) {
  const hourlyCards = document.querySelectorAll('.hourly-card');
  hourlyCards.forEach(card => {
      const tempElement = card.querySelector('.hourly-temp');
      const windElement = card.querySelector('.hourly-wind');

      if (tempElement && card.dataset.tempC) {
          const tempC = parseFloat(card.dataset.tempC);
          const tempF = parseFloat(card.dataset.tempF);
          tempElement.textContent = useMetric ? `${tempC}°C` : `${tempF}°F`;
      }

      if (windElement && card.dataset.windKmh) {
          const windKmh = parseFloat(card.dataset.windKmh);
          const windMph = parseFloat(card.dataset.windMph);
          windElement.textContent = useMetric ? `${windKmh} km/h` : `${windMph} mph`;
      }
  });
}

// Update updateForecastCards function to work with new structure
function updateForecastCards(useMetric) {
  const forecastCards = document.querySelectorAll('.forecast-card');
  forecastCards.forEach(card => {
      const tempElement = card.querySelector('.forecast-temp');
      const windElement = card.querySelector('.forecast-wind');

      if (tempElement && card.dataset.tempC) {
          const tempC = parseFloat(card.dataset.tempC);
          const tempF = parseFloat(card.dataset.tempF);
          
          // Handle both single temp and temp range
          if (card.dataset.tempMaxC) {
              const tempMaxC = parseFloat(card.dataset.tempMaxC);
              const tempMaxF = parseFloat(card.dataset.tempMaxF);
              tempElement.textContent = useMetric ? 
                  `${tempC}°C - ${tempMaxC}°C` : 
                  `${tempF}°F - ${tempMaxF}°F`;
          } else {
              tempElement.textContent = useMetric ? `${tempC}°C` : `${tempF}°F`;
          }
      }

      if (windElement && card.dataset.windKmh) {
          const windKmh = parseFloat(card.dataset.windKmh);
          const windMph = parseFloat(card.dataset.windMph);
          windElement.textContent = useMetric ? `${windKmh} km/h` : `${windMph} mph`;
      }
  });
}

// Update the function to check which tab is active and use its toggle state
function updateEmbeddedWeatherUnits() {
  const tempElement = document.querySelector('.embedded-weather-temp');
  const windElement = document.querySelector('.embedded-wind');
  
  // Determine which tab is active and use its unit setting
  const hourlyPanel = document.getElementById('hourly-panel');
  const forecastPanel = document.getElementById('forecast-panel');
  
  let useMetricForWeather;
  
  if (hourlyPanel && hourlyPanel.classList.contains('active')) {
    // Use hourly toggle state
    const hourlyToggle = document.getElementById("hourly-unit-toggle");
    useMetricForWeather = hourlyToggle ? !hourlyToggle.checked : true;
  } else if (forecastPanel && forecastPanel.classList.contains('active')) {
    // Use forecast toggle state
    const forecastToggle = document.getElementById("forecast-unit-toggle");
    useMetricForWeather = forecastToggle ? !forecastToggle.checked : true;
  } else {
    // Default to metric if no panel is active
    useMetricForWeather = true;
  }
  
  if (tempElement && tempElement.dataset.tempC) {
    const tempC = parseFloat(tempElement.dataset.tempC);
    const tempF = parseFloat(tempElement.dataset.tempF);
    tempElement.textContent = useMetricForWeather ? `${tempC}°C` : `${tempF}°F`;
  }
  
  if (windElement && windElement.dataset.windKmh) {
    const windKmh = parseFloat(windElement.dataset.windKmh);
    const windMph = parseFloat(windElement.dataset.windMph);
    windElement.textContent = useMetricForWeather ? `${windKmh} km/h` : `${windMph} mph`;
  }
}

//** Location Information and Region Detection Functions */
//** Location Information and Region Logic */
// Update the updateLocationInfo function to ensure forecast uses its own toggle
async function updateLocationInfo(lat, lng) {
  // Identify region
  const region = identifyRegion(lat);

  // Update UI with basic info
  document.getElementById('region').textContent = region.name;
  document.getElementById('climate').textContent = region.climate;
  document.getElementById('coordinates').textContent = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;

  // Save current location info
  currentLocationInfo = {
    lat: lat,
    lon: lng,
    lng: lng,
    region: region.name,
    climate: region.climate,
    name: `${lat.toFixed(4)}, ${lng.toFixed(4)}`
  };
  
  // Update window reference for AI routing
  window.currentLocationInfo = currentLocationInfo;

  try {
    // Fetch current weather
    const weatherData = await getCurrentWeather(lat, lng);

    // Display in embedded weather panel
    displayEmbeddedWeather(weatherData);

    // Update visibility if data is available
    const visibilityElement = document.getElementById('visibility');
    console.log('Visibility element:', visibilityElement);
    console.log('Weather data visibility:', weatherData.visibility);
    if (visibilityElement && weatherData.visibility !== undefined) {
      visibilityElement.textContent = weatherData.visibility >= 1000
        ? `${(weatherData.visibility / 1000).toFixed(1)} km`
        : `${weatherData.visibility} m`;
    }

    // Update sunrise/sunset
    console.log('Sunrise data:', weatherData.sunrise);
    console.log('Sunset data:', weatherData.sunset);
    console.log('Timezone data:', weatherData.timezone);
    if (weatherData.sunrise && weatherData.sunset) {
      updateSunriseSunset(weatherData);
    }

    // Fetch weather forecast from API
    const forecastResponse = await getWeatherForecast(lat, lng);
    currentForecast = forecastResponse.forecast;
    window.currentForecast = currentForecast;
    displayForecast(forecastResponse.forecast, region.name);

    // Display hourly forecast
    await displayHourlyForecast(lat, lng);

  } catch (error) {
    console.error("Error fetching weather data:", error);

    // ROBUST FALLBACK - Always use mock data when API fails
    console.log("Using fallback mock data instead of API");

    // Display mock embedded weather
    displayMockEmbeddedWeather(lat, lng);

    // Generate mock forecast data
    const mockData = createDemoForecast(lat, lng);
    currentForecast = mockData.forecast;
    window.currentForecast = currentForecast;
    displayForecast(mockData.forecast, region.name);

    // Also generate hourly forecast in fallback
    await displayHourlyForecast(lat, lng);
  }

  // Enable assistant
  enableAssistant();
}

function identifyRegion(lat) {
  const absLat = Math.abs(lat);

  if ((absLat <= 45 && lat >= 0) || (absLat <= 35 && lat < 0)) {
    return {
      name: "Equatorial",
      climate: "Tropic"
    };
  } else if (
    (absLat > 45 && absLat <= 65 && lat >= 0) ||
    (absLat > 35 && absLat <= 55 && lat < 0)
  ) {
    return {
      name: "Mid-Latitude",
      climate: "Sub-tropic & Temperate"
    };
  } else {
    return {
      name: "Polar",
      climate: "Tundra & Polar"
    };
  }
}

function updateSunriseSunset(weatherData) {
  const sunriseElement = document.getElementById('sunrise');
  const sunsetElement = document.getElementById('sunset');
  
  console.log('updateSunriseSunset called');
  console.log('Sunrise element:', sunriseElement);
  console.log('Sunset element:', sunsetElement);
  console.log('Weather data:', weatherData);
  
  if (!sunriseElement || !sunsetElement || !weatherData) {
    console.log('Missing elements or data');
    return;
  }
  
  // Format sunrise and sunset times using the location's timezone
  try {
    const timezone = weatherData.timezone || 0;
    const sunriseTime = new Date((weatherData.sunrise + timezone) * 1000);
    const sunsetTime = new Date((weatherData.sunset + timezone) * 1000);
    
    // Calculate timezone offset in hours for display
    const timezoneOffsetHours = timezone / 3600;
    const timezoneSign = timezoneOffsetHours >= 0 ? '+' : '-';
    const timezoneLabel = `GMT${timezoneSign}${Math.abs(timezoneOffsetHours)}`;

    sunriseElement.textContent = `${sunriseTime.toUTCString().slice(17, 22)} ${timezoneLabel}`;
    sunsetElement.textContent = `${sunsetTime.toUTCString().slice(17, 22)} ${timezoneLabel}`;
  } catch (e) {
    console.error("Error formatting sunrise/sunset:", e);
    sunriseElement.textContent = "-";
    sunsetElement.textContent = "-";
  }
}

//** Weather Display Functions */
//** Current Weather Display */
// Display embedded weather data
// Update displayEmbeddedWeather to use the active tab's unit setting
function displayEmbeddedWeather(data) {
  const embeddedWeatherContainer = document.getElementById("embedded-weather");
  const template = document.getElementById("embedded-weather-template");
  
  if (!embeddedWeatherContainer || !template) return;
  
  // Determine which unit system to use based on active tab
  let useMetricForDisplay;
  const hourlyPanel = document.getElementById('hourly-panel');
  const forecastPanel = document.getElementById('forecast-panel');
  
  if (hourlyPanel && hourlyPanel.classList.contains('active')) {
    const hourlyToggle = document.getElementById("hourly-unit-toggle");
    useMetricForDisplay = hourlyToggle ? !hourlyToggle.checked : true;
  } else if (forecastPanel && forecastPanel.classList.contains('active')) {
    const forecastToggle = document.getElementById("forecast-unit-toggle");
    useMetricForDisplay = forecastToggle ? !forecastToggle.checked : true;
  } else {
    // Default to metric
    useMetricForDisplay = true;
  }
  
  // Clone template
  const weatherContent = document.importNode(template.content, true);
  
  // Set temperature
  const tempElement = weatherContent.querySelector('.embedded-weather-temp');
  const tempC = Math.round(data.temperature.celsius);
  const tempF = Math.round(data.temperature.fahrenheit);
  tempElement.textContent = useMetricForDisplay ? `${tempC}°C` : `${tempF}°F`;
  tempElement.dataset.tempC = tempC;
  tempElement.dataset.tempF = tempF;
  
  // Set description
  weatherContent.querySelector('.embedded-weather-desc').textContent = 
    data.weather.description.charAt(0).toUpperCase() + data.weather.description.slice(1);
  
  // Set weather icon
  const iconElement = weatherContent.querySelector('.embedded-weather-icon');
  iconElement.src = `https://openweathermap.org/img/wn/${data.weather.icon}@2x.png`;
  iconElement.alt = data.weather.description;
  
  // Set humidity
  weatherContent.querySelector('.embedded-humidity').textContent = data.humidity;
  
  // Set wind speed
  const windElement = weatherContent.querySelector('.embedded-wind');
  const windKmh = Math.round(data.wind_speed.kmh);
  const windMph = Math.round(data.wind_speed.mph);
  windElement.textContent = useMetricForDisplay ? `${windKmh} km/h` : `${windMph} mph`;
  windElement.dataset.windKmh = windKmh;
  windElement.dataset.windMph = windMph;
  
  // Set pressure
  weatherContent.querySelector('.embedded-pressure').textContent = data.pressure;

  // Set running/biking scores
  const setActivityBadge = (actData, ratingSel, scoreSel) => {
    const calculated = actData && actData.confidence > 0 && actData.rating !== '--';
    const textEl = weatherContent.querySelector(ratingSel);
    const scoreEl = weatherContent.querySelector(scoreSel);
    if (textEl) {
      textEl.textContent = calculated ? actData.rating : '--';
      textEl.className = calculated ? `hourly-rating-text ${actData.rating.toLowerCase()}` : 'hourly-rating-text';
    }
    if (scoreEl) scoreEl.textContent = calculated ? `${actData.confidence}%` : '--';
  };
  setActivityBadge(data.running, '.hourly-rating.running .hourly-rating-text', '.embedded-running-score');
  setActivityBadge(data.biking,  '.hourly-rating.biking .hourly-rating-text',  '.embedded-biking-score');

  // Clear container and add new content
  embeddedWeatherContainer.innerHTML = '';
  embeddedWeatherContainer.appendChild(weatherContent);
}

// Update displayMockEmbeddedWeather to use the active tab's unit setting
function displayMockEmbeddedWeather(lat, lng) {
  const embeddedWeatherContainer = document.getElementById("embedded-weather");
  const template = document.getElementById("embedded-weather-template");
  
  if (!embeddedWeatherContainer || !template) return;
  
  // Determine which unit system to use based on active tab
  let useMetricForDisplay;
  const hourlyPanel = document.getElementById('hourly-panel');
  const forecastPanel = document.getElementById('forecast-panel');
  
  if (hourlyPanel && hourlyPanel.classList.contains('active')) {
    const hourlyToggle = document.getElementById("hourly-unit-toggle");
    useMetricForDisplay = hourlyToggle ? !hourlyToggle.checked : true;
  } else if (forecastPanel && forecastPanel.classList.contains('active')) {
    const forecastToggle = document.getElementById("forecast-unit-toggle");
    useMetricForDisplay = forecastToggle ? !forecastToggle.checked : true;
  } else {
    // Default to metric
    useMetricForDisplay = true;
  }
  
  // Generate mock data based on location
  const region = identifyRegion(lat);
  
  let baseTemp;
  if (region.name === "Equatorial") {
    baseTemp = 28;
  } else if (region.name === "Mid-Latitude") {
    baseTemp = 18;
  } else { // Polar
    baseTemp = 5;
  }
  
  // Add some variation
  const latVariance = Math.sin(lat / 10) * 3;
  const lngVariance = Math.cos(lng / 20) * 2;
  
  const tempC = Math.round(baseTemp + latVariance + lngVariance);
  const tempF = Math.round((tempC * 9/5) + 32);
  
  // Clone template
  const weatherContent = document.importNode(template.content, true);
  
  // Set temperature using active tab's unit setting
  const tempElement = weatherContent.querySelector('.embedded-weather-temp');
  tempElement.textContent = useMetricForDisplay ? `${tempC}°C` : `${tempF}°F`;
  tempElement.dataset.tempC = tempC;
  tempElement.dataset.tempF = tempF;
  
  // Set description and icon based on temperature
  let weatherDesc, weatherIcon;
  if (tempC > 25) {
    weatherDesc = "Clear sky";
    weatherIcon = "01d";
  } else if (tempC > 15) {
    weatherDesc = "Partly cloudy";
    weatherIcon = "02d";
  } else if (tempC > 5) {
    weatherDesc = "Cloudy";
    weatherIcon = "03d";
  } else {
    weatherDesc = "Light snow";
    weatherIcon = "13d";
  }
  
  weatherContent.querySelector('.embedded-weather-desc').textContent = weatherDesc;
  
  // Set weather icon
  const iconElement = weatherContent.querySelector('.embedded-weather-icon');
  iconElement.src = `https://openweathermap.org/img/wn/${weatherIcon}@2x.png`;
  iconElement.alt = weatherDesc;
  
  // Set humidity based on climate
  const humidity = region.name === "Equatorial" ? 75 : (region.name === "Mid-Latitude" ? 60 : 40);
  weatherContent.querySelector('.embedded-humidity').textContent = humidity;
  
  // Set wind speed using active tab's unit setting
  const windElement = weatherContent.querySelector('.embedded-wind');
  const windKmh = Math.round(10 + Math.random() * 15);
  const windMph = Math.round(windKmh * 0.621371);
  windElement.textContent = useMetricForDisplay ? `${windKmh} km/h` : `${windMph} mph`;
  windElement.dataset.windKmh = windKmh;
  windElement.dataset.windMph = windMph;
  
  // Set pressure - normal is around 1013 hPa
  weatherContent.querySelector('.embedded-pressure').textContent = Math.round(1013 + (Math.random() - 0.5) * 20);

  // Set mock running/biking scores based on temperature
  const mockRunScore = tempC >= 10 && tempC <= 22 ? 85 : (tempC >= 5 && tempC <= 28 ? 60 : 35);
  const mockBikeScore = tempC >= 10 && tempC <= 25 ? 80 : (tempC >= 5 && tempC <= 30 ? 55 : 30);
  const getLabel = s => s >= 80 ? 'good' : s >= 40 ? 'moderate' : 'bad';

  const runScore = weatherContent.querySelector('.embedded-running-score');
  if (runScore) runScore.textContent = `${mockRunScore}%`;
  const runText = weatherContent.querySelector('.hourly-rating.running .hourly-rating-text');
  if (runText) { const lbl = getLabel(mockRunScore); runText.textContent = lbl.charAt(0).toUpperCase() + lbl.slice(1); runText.className = `hourly-rating-text ${lbl}`; }

  const bikeScore = weatherContent.querySelector('.embedded-biking-score');
  if (bikeScore) bikeScore.textContent = `${mockBikeScore}%`;
  const bikeText = weatherContent.querySelector('.hourly-rating.biking .hourly-rating-text');
  if (bikeText) { const lbl = getLabel(mockBikeScore); bikeText.textContent = lbl.charAt(0).toUpperCase() + lbl.slice(1); bikeText.className = `hourly-rating-text ${lbl}`; }

  // Clear container and add new content
  embeddedWeatherContainer.innerHTML = '';
  embeddedWeatherContainer.appendChild(weatherContent);
}

//** Forecast Display Functions */
//** Forecast Display */
// Update displayHourlyForecast function to fetch real data
// function displayHourlyForecast(lat, lng) {
//   const hourlyContainer = document.getElementById("hourly-container");
//   if (!hourlyContainer) return;

//   // Get the hourly toggle state
//   const hourlyToggle = document.getElementById("hourly-unit-toggle");
//   const useMetricHourly = hourlyToggle ? !hourlyToggle.checked : true;

//   hourlyContainer.innerHTML = '';
//   const now = new Date();
//   const currentHour = now.getHours();
  
//   for (let i = 0; i < 5; i++) {
//       const hourlyData = generateHourlyMockData(lat, lng, currentHour + i, now);
      
//       const hourlyTemplate = document.getElementById("hourly-card-template");
//       const cardClone = hourlyTemplate.content.cloneNode(true);
//       const card = cardClone.querySelector('.hourly-card');

//       // Set time
//       const hour = (currentHour + i) % 24;
//       const timeString = formatHourString(hour);
//       cardClone.querySelector('.hourly-time').textContent = timeString;

//       // Set weather info
//       cardClone.querySelector('.hourly-desc').textContent = hourlyData.weather_description;
//       cardClone.querySelector('.hourly-weather-icon').src =
//           `https://openweathermap.org/img/wn/${hourlyData.weather_icon}@2x.png`;

//       // Store temperature and wind values as data attributes
//       card.dataset.tempC = hourlyData.factors.temperature.celsius;
//       card.dataset.tempF = hourlyData.factors.temperature.fahrenheit;
//       card.dataset.windKmh = hourlyData.factors.wind_speed.kmh;
//       card.dataset.windMph = hourlyData.factors.wind_speed.mph;

//       // Set temperature using hourly toggle state
//       const tempElement = cardClone.querySelector('.hourly-temp');
//       tempElement.textContent = useMetricHourly 
//           ? `${hourlyData.factors.temperature.celsius}°C`
//           : `${hourlyData.factors.temperature.fahrenheit}°F`;

//       // Set factors
//       cardClone.querySelector('.hourly-precip').textContent = `${hourlyData.factors.precipitation}%`;
      
//       const windElement = cardClone.querySelector('.hourly-wind');
//       windElement.textContent = useMetricHourly
//           ? `${hourlyData.factors.wind_speed.kmh} km/h`
//           : `${hourlyData.factors.wind_speed.mph} mph`;

//       cardClone.querySelector('.hourly-humidity').textContent = `${hourlyData.factors.humidity}%`;
//       cardClone.querySelector('.hourly-uv').textContent = `UV: ${hourlyData.factors.uv_index}`;
      
//       // Set pollen information
//       const pollenText = getPollenLevelText(hourlyData.factors.pollen);
//       cardClone.querySelector('.hourly-pollen').textContent = pollenText;

//       // Set ratings and confidence scores
//       const runningRating = cardClone.querySelector('.running .hourly-rating-text');
//       const bikingRating = cardClone.querySelector('.biking .hourly-rating-text');
//       const runningConfidence = cardClone.querySelector('.running .hourly-confidence');
//       const bikingConfidence = cardClone.querySelector('.biking .hourly-confidence');
      
//       runningRating.textContent = hourlyData.running.rating;
//       runningRating.className = `hourly-rating-text ${hourlyData.running.rating.toLowerCase()}`;
//       runningConfidence.textContent = `${hourlyData.running.confidence}%`;
      
//       bikingRating.textContent = hourlyData.biking.rating;
//       bikingRating.className = `hourly-rating-text ${hourlyData.biking.rating.toLowerCase()}`;
//       bikingConfidence.textContent = `${hourlyData.biking.confidence}%`;

//       hourlyContainer.appendChild(cardClone);
//   }
// }
async function displayHourlyForecast(lat, lng) {
  const hourlyContainer = document.getElementById("hourly-container");
  if (!hourlyContainer) return;

  // Get the hourly toggle state
  const hourlyToggle = document.getElementById("hourly-unit-toggle");
  const useMetricHourly = hourlyToggle ? !hourlyToggle.checked : true;

  // Show loading state
  hourlyContainer.innerHTML = '<div class="loading"><i class="fas fa-spinner spinner"></i> Loading hourly forecast...</div>';

  try {
    // Fetch real hourly data from API
    const hourlyResponse = await getHourlyForecast(lat, lng);
    const hourlyData = hourlyResponse.forecast || hourlyResponse;

    // Clear container
    hourlyContainer.innerHTML = '';
    
    // Display up to 5 entries (15 hours with 3-hour intervals)
    const entriesToShow = Math.min(5, hourlyData.length);
    
    for (let i = 0; i < entriesToShow; i++) {
      const hourlyEntry = hourlyData[i];
      
      const hourlyTemplate = document.getElementById("hourly-card-template");
      const cardClone = hourlyTemplate.content.cloneNode(true);
      const card = cardClone.querySelector('.hourly-card');

      // Format time from the API response
      const dateTime = new Date(hourlyEntry.date);
      const timeString = dateTime.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true
      });
      cardClone.querySelector('.hourly-time').textContent = timeString;

      // Set weather info
      cardClone.querySelector('.hourly-desc').textContent = hourlyEntry.weather_description;
      cardClone.querySelector('.hourly-weather-icon').src =
          `https://openweathermap.org/img/wn/${hourlyEntry.weather_icon}@2x.png`;

      // Store temperature and wind values as data attributes
      card.dataset.tempC = hourlyEntry.factors.temperature.celsius;
      card.dataset.tempF = hourlyEntry.factors.temperature.fahrenheit;
      card.dataset.windKmh = hourlyEntry.factors.wind_speed.kmh;
      card.dataset.windMph = hourlyEntry.factors.wind_speed.mph;

      // Set temperature using hourly toggle state
      const tempElement = cardClone.querySelector('.hourly-temp');
      tempElement.textContent = useMetricHourly
          ? `${hourlyEntry.factors.temperature.celsius}°C`
          : `${hourlyEntry.factors.temperature.fahrenheit}°F`;

      // Set factors
      cardClone.querySelector('.hourly-precip').textContent = `${hourlyEntry.factors.precipitation}%`;
      
      const windElement = cardClone.querySelector('.hourly-wind');
      windElement.textContent = useMetricHourly
          ? `${hourlyEntry.factors.wind_speed.kmh} km/h`
          : `${hourlyEntry.factors.wind_speed.mph} mph`;

      cardClone.querySelector('.hourly-humidity').textContent = `${hourlyEntry.factors.humidity}%`;
      cardClone.querySelector('.hourly-uv').textContent = `UV: ~${hourlyEntry.factors.uv_index} (est.)`;
      
      // Set pollen information
      const pollenText = getPollenLevelText(hourlyEntry.factors.pollen);
      cardClone.querySelector('.hourly-pollen').textContent = `${pollenText} (est.)`;

      // Set ratings and confidence scores from API response
      const runningRating = cardClone.querySelector('.running .hourly-rating-text');
      const bikingRating = cardClone.querySelector('.biking .hourly-rating-text');
      const runningConfidence = cardClone.querySelector('.running .hourly-confidence');
      const bikingConfidence = cardClone.querySelector('.biking .hourly-confidence');
      
      if (hourlyEntry.running) {
        runningRating.textContent = hourlyEntry.running.rating;
        runningRating.className = `hourly-rating-text ${hourlyEntry.running.rating.toLowerCase()}`;
        runningConfidence.textContent = `${hourlyEntry.running.confidence}%`;
      }
      
      if (hourlyEntry.biking) {
        bikingRating.textContent = hourlyEntry.biking.rating;
        bikingRating.className = `hourly-rating-text ${hourlyEntry.biking.rating.toLowerCase()}`;
        bikingConfidence.textContent = `${hourlyEntry.biking.confidence}%`;
      }

      hourlyContainer.appendChild(cardClone);
    }

  } catch (error) {
    console.error("Error fetching hourly forecast:", error);
    
    // Fallback to mock data if API fails
    console.log("Using fallback mock data for hourly forecast");
    hourlyContainer.innerHTML = '';
    
    const now = new Date();
    const currentHour = now.getHours();
    
    for (let i = 0; i < 5; i++) {
        const hourlyData = generateHourlyMockData(lat, lng, currentHour + (i * 3), now); // 3-hour intervals
        
        const hourlyTemplate = document.getElementById("hourly-card-template");
        const cardClone = hourlyTemplate.content.cloneNode(true);
        const card = cardClone.querySelector('.hourly-card');

        // Set time (3-hour intervals)
        const hour = (currentHour + (i * 3)) % 24;
        const timeString = formatHourString(hour);
        cardClone.querySelector('.hourly-time').textContent = timeString;

        // Set weather info and other elements (same as before)
        cardClone.querySelector('.hourly-desc').textContent = hourlyData.weather_description;
        cardClone.querySelector('.hourly-weather-icon').src =
            `https://openweathermap.org/img/wn/${hourlyData.weather_icon}@2x.png`;

        // Store temperature and wind values as data attributes
        card.dataset.tempC = hourlyData.factors.temperature.celsius;
        card.dataset.tempF = hourlyData.factors.temperature.fahrenheit;
        card.dataset.windKmh = hourlyData.factors.wind_speed.kmh;
        card.dataset.windMph = hourlyData.factors.wind_speed.mph;

        // Set temperature using hourly toggle state
        const tempElement = cardClone.querySelector('.hourly-temp');
        tempElement.textContent = useMetricHourly
            ? `${hourlyData.factors.temperature.celsius}°C`
            : `${hourlyData.factors.temperature.fahrenheit}°F`;

        // Set factors
        cardClone.querySelector('.hourly-precip').textContent = `${hourlyData.factors.precipitation}%`;
        
        const windElement = cardClone.querySelector('.hourly-wind');
        windElement.textContent = useMetricHourly
            ? `${hourlyData.factors.wind_speed.kmh} km/h`
            : `${hourlyData.factors.wind_speed.mph} mph`;

        cardClone.querySelector('.hourly-humidity').textContent = `${hourlyData.factors.humidity}%`;
        cardClone.querySelector('.hourly-uv').textContent = `UV: ~${hourlyData.factors.uv_index} (est.)`;
        
        // Set pollen information
        const pollenText = getPollenLevelText(hourlyData.factors.pollen);
        cardClone.querySelector('.hourly-pollen').textContent = `${pollenText} (est.)`;

        // Set ratings and confidence scores
        const runningRating = cardClone.querySelector('.running .hourly-rating-text');
        const bikingRating = cardClone.querySelector('.biking .hourly-rating-text');
        const runningConfidence = cardClone.querySelector('.running .hourly-confidence');
        const bikingConfidence = cardClone.querySelector('.biking .hourly-confidence');
        
        runningRating.textContent = hourlyData.running.rating;
        runningRating.className = `hourly-rating-text ${hourlyData.running.rating.toLowerCase()}`;
        runningConfidence.textContent = `${hourlyData.running.confidence}%`;
        
        bikingRating.textContent = hourlyData.biking.rating;
        bikingRating.className = `hourly-rating-text ${hourlyData.biking.rating.toLowerCase()}`;
        bikingConfidence.textContent = `${hourlyData.biking.confidence}%`;

        hourlyContainer.appendChild(cardClone);
    }
  }
}

// Helper function to format hour string
function formatHourString(hour) {
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 || 12;
  return `${hour12}:00 ${ampm}`;
}

// Update the generateHourlyMockData function to include pollen
function generateHourlyMockData(lat, lng, hour, baseDate) {
  const region = identifyRegion(lat);
  
  // Base temperature varies by hour and region
  let baseTemp;
  if (region.name === "Equatorial") {
      baseTemp = 26 + Math.sin((hour - 6) * Math.PI / 12) * 4; // Varies 22-30°C
  } else if (region.name === "Mid-Latitude") {
      baseTemp = 18 + Math.sin((hour - 6) * Math.PI / 12) * 6; // Varies 12-24°C
  } else {
      baseTemp = 8 + Math.sin((hour - 6) * Math.PI / 12) * 3; // Varies 5-11°C
  }
  
  const tempC = Math.round(baseTemp);
  const tempF = Math.round((tempC * 9/5) + 32);
  
  // Other factors with hourly variation
  const precipitation = Math.max(0, Math.round(15 + Math.sin(hour * Math.PI / 8) * 10));
  const windKmh = Math.round(10 + Math.cos(hour * Math.PI / 6) * 8);
  const windMph = Math.round(windKmh * 0.621371);
  const humidity = Math.round(50 + Math.sin(hour * Math.PI / 12) * 20);
  const uvIndex = Math.max(0, Math.round(6 * Math.sin((hour - 6) * Math.PI / 12)));
  
  // Generate pollen data - varies by hour, season, and region
  let basePollen;
  if (region.name === "Equatorial") {
      basePollen = 60; // Generally higher pollen in tropical areas
  } else if (region.name === "Mid-Latitude") {
      basePollen = 40; // Moderate pollen levels
  } else {
      basePollen = 20; // Lower pollen in polar regions
  }
  
  // Pollen varies by hour (typically higher in morning and evening)
  const hourlyPollenMultiplier = 0.8 + 0.4 * Math.sin((hour - 6) * Math.PI / 12);
  const pollen = Math.max(0, Math.round(basePollen * hourlyPollenMultiplier + (Math.random() - 0.5) * 20));
  
  // Weather description and icon based on conditions
  let weatherDesc, weatherIcon;
  if (precipitation > 30) {
      weatherDesc = "Light rain";
      weatherIcon = "10d";
  } else if (precipitation > 15) {
      weatherDesc = "Partly cloudy";
      weatherIcon = "02d";
  } else {
      weatherDesc = "Clear sky";
      weatherIcon = "01d";
  }
  
  // Calculate ratings and confidence scores (pollen affects ratings)
  const runningRating = tempC >= 15 && tempC <= 25 && precipitation <= 20 && pollen <= 60 ? "Good" :
                       (tempC >= 10 && tempC <= 30 && precipitation <= 40 && pollen <= 100) ? "Moderate" : "Bad";
  const bikingRating = tempC >= 12 && tempC <= 28 && precipitation <= 15 && windKmh <= 20 && pollen <= 80 ? "Good" :
                      (tempC >= 5 && tempC <= 35 && precipitation <= 30 && windKmh <= 30 && pollen <= 120) ? "Moderate" : "Bad";
  
  // Generate confidence scores (lower confidence with high pollen)
  const pollenPenalty = Math.max(0, (pollen - 50) / 100 * 10); // Reduce confidence for high pollen
  
  const runningConfidence = Math.max(30, Math.min(95,
      (runningRating === "Good" ? Math.round(80 + Math.random() * 15) :
       runningRating === "Moderate" ? Math.round(60 + Math.random() * 20) :
       Math.round(30 + Math.random() * 30)) - pollenPenalty
  ));
  
  const bikingConfidence = Math.max(30, Math.min(95,
      (bikingRating === "Good" ? Math.round(80 + Math.random() * 15) :
       bikingRating === "Moderate" ? Math.round(60 + Math.random() * 20) :
       Math.round(30 + Math.random() * 30)) - pollenPenalty
  ));
  
  return {
      factors: {
          temperature: { celsius: tempC, fahrenheit: tempF },
          precipitation: precipitation,
          wind_speed: { kmh: windKmh, mph: windMph },
          humidity: humidity,
          uv_index: uvIndex,
          pollen: pollen
      },
      weather_description: weatherDesc,
      weather_icon: weatherIcon,
      running: { 
          rating: runningRating, 
          confidence: Math.round(runningConfidence)
      },
      biking: { 
          rating: bikingRating, 
          confidence: Math.round(bikingConfidence)
      }
  };
}

// Helper function to get pollen level text
function getPollenLevelText(pollenValue) {
  if (pollenValue <= 30) return "Low";
  if (pollenValue <= 70) return "Moderate";
  if (pollenValue <= 120) return "High";
  return "Very High";
}

// Display the weather forecast for the next 5 days
// Update displayForecast function to use the new template structure
function displayForecast(forecastData, regionName) {
  const forecastContainer = document.getElementById("forecast-container");
  if (!forecastContainer) return;

  // Get the forecast toggle state
  const forecastToggle = document.getElementById("forecast-unit-toggle");
  const useMetricForecast = forecastToggle ? !forecastToggle.checked : true;

  // Clear forecast container
  forecastContainer.innerHTML = '';

  // Process each day's forecast
  forecastData.forEach(day => {
      // Clone the template
      const forecastTemplate = document.getElementById("forecast-card-template");
      const cardClone = forecastTemplate.content.cloneNode(true);
      const card = cardClone.querySelector('.forecast-card');

      // Format date
      const date = new Date(day.date);
      const formattedDate = date.toLocaleDateString('en-US', {
          weekday: 'short',
          month: 'short',
          day: 'numeric'
      });

      // Set date and weather info
      cardClone.querySelector('.forecast-time').textContent = formattedDate;
      cardClone.querySelector('.forecast-desc').textContent = day.weather_description;
      cardClone.querySelector('.forecast-weather-icon').src =
          `https://openweathermap.org/img/wn/${day.weather_icon}@2x.png`;

      // Store temperature and wind values as data attributes for unit toggling
      card.dataset.tempC = day.factors.temperature.celsius;
      card.dataset.tempF = day.factors.temperature.fahrenheit;
      card.dataset.windKmh = day.factors.wind_speed.kmh;
      card.dataset.windMph = day.factors.wind_speed.mph;

      // Handle temperature range if available
      if (day.factors.temperature.max_celsius) {
          card.dataset.tempMaxC = day.factors.temperature.max_celsius;
          card.dataset.tempMaxF = day.factors.temperature.max_fahrenheit;
      }

      // Set temperature using forecast toggle state
      const tempElement = cardClone.querySelector('.forecast-temp');
      if (day.factors.temperature.max_celsius) {
          // Temperature range
          tempElement.textContent = useMetricForecast
              ? `${day.factors.temperature.celsius}°C - ${day.factors.temperature.max_celsius}°C`
              : `${day.factors.temperature.fahrenheit}°F - ${day.factors.temperature.max_fahrenheit}°F`;
      } else {
          // Single temperature
          tempElement.textContent = useMetricForecast
              ? `${day.factors.temperature.celsius}°C`
              : `${day.factors.temperature.fahrenheit}°F`;
      }

      // Set factors
      cardClone.querySelector('.forecast-precip').textContent = `${day.factors.precipitation}%`;
      
      const windElement = cardClone.querySelector('.forecast-wind');
      windElement.textContent = useMetricForecast
          ? `${day.factors.wind_speed.kmh} km/h`
          : `${day.factors.wind_speed.mph} mph`;

      cardClone.querySelector('.forecast-humidity').textContent = `${day.factors.humidity}%`;
      cardClone.querySelector('.forecast-uv').textContent = `~${day.factors.uv_index} (est.)`;

      // Set pollen information
      const pollenText = getPollenLevelText(day.factors.pollen);
      cardClone.querySelector('.forecast-pollen').textContent = `${pollenText} (est.)`;

      // Set ratings and confidence scores
      const runningRating = cardClone.querySelector('.running .forecast-rating-text');
      const bikingRating = cardClone.querySelector('.biking .forecast-rating-text');
      const runningConfidence = cardClone.querySelector('.running .forecast-confidence');
      const bikingConfidence = cardClone.querySelector('.biking .forecast-confidence');
      
      if (runningRating && day.running) {
          runningRating.textContent = day.running.rating;
          runningRating.className = `forecast-rating-text ${day.running.rating.toLowerCase()}`;
          if (runningConfidence) {
              runningConfidence.textContent = `${day.running.confidence}%`;
          }
      }
      
      if (bikingRating && day.biking) {
          bikingRating.textContent = day.biking.rating;
          bikingRating.className = `forecast-rating-text ${day.biking.rating.toLowerCase()}`;
          if (bikingConfidence) {
              bikingConfidence.textContent = `${day.biking.confidence}%`;
          }
      }

      // Add the card to the container
      forecastContainer.appendChild(cardClone);
  });
}

//** AI Assistant Functions */
//** AI Assistant Functions */
function enableAssistant() {
  const userInput = document.getElementById("user-input");
  const sendButton = document.getElementById("send-button");

  if (userInput) userInput.disabled = false;
  if (sendButton) sendButton.disabled = false;

  // Add a welcome message if it's the first time enabling
  const chatMessages = document.getElementById("chat-messages");
  if (
    chatMessages &&
    chatMessages.querySelectorAll(".assistant-message").length === 0
  ) {
    addAssistantMessage(
      `Welcome to RunBiX Assistant! I see you've selected a location in the ${currentLocationInfo.region} region with ${currentLocationInfo.climate} climate. How can I help with your running or biking plans?`
    );
  }
}

// async function handleAssistantMessage(message) {
//   if (!message || message.trim() === "") return;

//   const userInput = document.getElementById("user-input");
//   const sendButton = document.getElementById("send-button");

//   // Add user message to chat
//   addUserMessage(message);

//   // Clear input field
//   if (userInput) userInput.value = "";

//   // Disable input while processing
//   if (userInput) userInput.disabled = true;
//   if (sendButton) sendButton.disabled = true;

//   // Add loading message
//   const chatMessages = document.getElementById("chat-messages");
//   const loadingMessageId = 'loading-message-' + Date.now();
  
//   const loadingMessage = document.createElement('div');
//   loadingMessage.className = 'message assistant-message';
//   loadingMessage.id = loadingMessageId;
//   loadingMessage.textContent = 'Thinking...';
  
//   if (chatMessages) {
//     chatMessages.appendChild(loadingMessage);
//     chatMessages.scrollTop = chatMessages.scrollHeight;
//   }

//   try {
//     // Call the AI assistant API
//     const response = await chatWithAssistant(message, currentLocationInfo, currentForecast);
    
//     // Update the thinking message with the actual response
//     const loadingMessageElement = document.getElementById(loadingMessageId);
//     if (loadingMessageElement) {
//       loadingMessageElement.textContent = response.response;
//     } else {
//       // Fallback - add a new message if we can't update the existing one
//       addAssistantMessage(response.response);
//     }
//   } catch (error) {
//     console.error("Error chatting with assistant:", error);
    
//     // Generate a fallback response using mock data
//     const fallbackResponse = getMockAssistantResponse(message, {
//       location: currentLocationInfo,
//       forecast: currentForecast
//     });
    
//     // Update the thinking message with the fallback response
//     const loadingMessageElement = document.getElementById(loadingMessageId);
//     if (loadingMessageElement) {
//       loadingMessageElement.textContent = fallbackResponse;
//     } else {
//       // Fallback - add a new message if we can't update the existing one
//       addAssistantMessage(fallbackResponse);
//     }
//   } finally {
//     // Re-enable input
//     if (userInput) {
//       userInput.disabled = false;
//       userInput.focus();
//     }
//     if (sendButton) sendButton.disabled = false;
    
//     // Scroll chat to bottom
//     if (chatMessages) {
//       chatMessages.scrollTop = chatMessages.scrollHeight;
//     }
//   }
// }
async function handleAssistantMessage(message) {
  if (!message || message.trim() === "") return;

  const userInput = document.getElementById("user-input");
  const sendButton = document.getElementById("send-button");

  // Add user message to chat (only if it's a new message, not an edit)
  if (userInput && userInput.value.trim() === message) {
    addUserMessage(message);
    userInput.value = "";
  }

  // Disable input while processing
  if (userInput) userInput.disabled = true;
  if (sendButton) sendButton.disabled = true;

  // Add loading message
  const chatMessages = document.getElementById("chat-messages");
  const loadingMessageId = 'loading-message-' + Date.now();
  
  const loadingMessage = document.createElement('div');
  loadingMessage.className = 'message assistant-message';
  loadingMessage.id = loadingMessageId;
  loadingMessage.innerHTML = '<p><em>Thinking...</em></p>';
  
  if (chatMessages) {
    chatMessages.appendChild(loadingMessage);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  try {
    // Call the AI assistant API
    const response = await chatWithAssistant(message, currentLocationInfo, currentForecast);
    
    // Update the thinking message with the actual response
    const loadingMessageElement = document.getElementById(loadingMessageId);
    if (loadingMessageElement) {
      const formattedResponse = formatAIResponse(response.response);
      loadingMessageElement.innerHTML = formattedResponse;
    } else {
      // Fallback - add a new message if we can't update the existing one
      addAssistantMessage(response.response);
    }
  } catch (error) {
    console.error("Error chatting with assistant:", error);
    
    // Generate a fallback response using mock data
    const fallbackResponse = getMockAssistantResponse(message, {
      location: currentLocationInfo,
      forecast: currentForecast
    });
    
    // Update the thinking message with the fallback response
    const loadingMessageElement = document.getElementById(loadingMessageId);
    if (loadingMessageElement) {
      const formattedResponse = formatAIResponse(fallbackResponse);
      loadingMessageElement.innerHTML = formattedResponse;
    } else {
      // Fallback - add a new message if we can't update the existing one
      addAssistantMessage(fallbackResponse);
    }
  } finally {
    // Re-enable input
    if (userInput) {
      userInput.disabled = false;
      userInput.focus();
    }
    if (sendButton) sendButton.disabled = false;
    
    // Scroll chat to bottom
    if (chatMessages) {
      chatMessages.scrollTop = chatMessages.scrollHeight;
    }
  }
}

// function addUserMessage(message) {
//   const chatMessages = document.getElementById("chat-messages");
  
//   if (chatMessages) {
//     const messageElement = document.createElement('div');
//     messageElement.className = 'message user-message';
//     messageElement.textContent = message;
    
//     chatMessages.appendChild(messageElement);
//     chatMessages.scrollTop = chatMessages.scrollHeight;
//   }
// }
function addUserMessage(message) {
  const chatMessages = document.getElementById("chat-messages");
  
  if (chatMessages) {
    const messageElement = document.createElement('div');
    messageElement.className = 'message user-message';
    messageElement.innerHTML = `
      <div class="message-content">${escapeHtml(message)}</div>
      <div class="message-actions">
        <button class="edit-btn" onclick="editMessage(this)">
          <i class="fas fa-edit"></i>
        </button>
      </div>
      <div class="message-edit-form">
        <textarea class="message-edit-input">${escapeHtml(message)}</textarea>
        <div class="message-edit-actions">
          <button class="save-edit-btn" onclick="saveEditedMessage(this)">Save</button>
          <button class="cancel-edit-btn" onclick="cancelEdit(this)">Cancel</button>
        </div>
      </div>
    `;
    
    chatMessages.appendChild(messageElement);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }
}

// function addAssistantMessage(message) {
//   const chatMessages = document.getElementById("chat-messages");
  
//   if (chatMessages) {
//     const messageElement = document.createElement('div');
//     messageElement.className = 'message assistant-message';
//     messageElement.textContent = message;
    
//     chatMessages.appendChild(messageElement);
//     chatMessages.scrollTop = chatMessages.scrollHeight;
    
//     return messageElement;
//   }
  
//   return null;
// }
function addAssistantMessage(message) {
  const chatMessages = document.getElementById("chat-messages");
  
  if (chatMessages) {
    const messageElement = document.createElement('div');
    messageElement.className = 'message assistant-message';
    
    // Format the AI response properly
    const formattedMessage = formatAIResponse(message);
    messageElement.innerHTML = formattedMessage;
    
    chatMessages.appendChild(messageElement);
    chatMessages.scrollTop = chatMessages.scrollHeight;
    
    return messageElement;
  }
  
  return null;
}

//** Export and Module Integration */
//** Helpers and Integration */
// Create CSS loaders dynamically to avoid webpack issues with Leaflet assets
function loadLeafletCSS() {
  // Define the CSS files to load
  const cssFiles = [
    'https://unpkg.com/leaflet@1.9.3/dist/leaflet.css',
    'https://unpkg.com/leaflet-draw@1.0.4/dist/leaflet.draw.css',
    'https://unpkg.com/leaflet-search@3.0.2/dist/leaflet-search.min.css'
  ];
  
  // Create link elements for each CSS file
  cssFiles.forEach(file => {
    if (!document.querySelector(`link[href="${file}"]`)) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = file;
      document.head.appendChild(link);
    }
  });
}

// Fix Leaflet icons - helper function
function fixLeafletDefaultIcon() {
  // Fix default icon path issues in Leaflet
  delete L.Icon.Default.prototype._getIconUrl;
  
  L.Icon.Default.mergeOptions({
    iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.3/dist/images/marker-icon-2x.png',
    iconUrl: 'https://unpkg.com/leaflet@1.9.3/dist/images/marker-icon.png',
    shadowUrl: 'https://unpkg.com/leaflet@1.9.3/dist/images/marker-shadow.png',
  });
}

// Initialize when the document is ready
document.addEventListener('DOMContentLoaded', () => {
  // Load CSS
  loadLeafletCSS();
  
  // Fix Leaflet icon issue
  fixLeafletDefaultIcon();
  
  // Initialize application
  initializeApp();
});

//** Utility functions for AI chat messages */
// Message editing functions
function editMessage(button) {
  const messageElement = button.closest('.message');
  const editForm = messageElement.querySelector('.message-edit-form');
  const messageContent = messageElement.querySelector('.message-content');
  
  editForm.classList.add('active');
  messageContent.style.display = 'none';
  
  // Focus on the textarea
  const textarea = editForm.querySelector('.message-edit-input');
  textarea.focus();
}

function cancelEdit(button) {
  const messageElement = button.closest('.message');
  const editForm = messageElement.querySelector('.message-edit-form');
  const messageContent = messageElement.querySelector('.message-content');
  
  editForm.classList.remove('active');
  messageContent.style.display = 'block';
  
  // Reset textarea to original content
  const textarea = editForm.querySelector('.message-edit-input');
  const originalText = messageContent.textContent;
  textarea.value = originalText;
}

function saveEditedMessage(button) {
  const messageElement = button.closest('.message');
  const editForm = messageElement.querySelector('.message-edit-form');
  const messageContent = messageElement.querySelector('.message-content');
  const textarea = editForm.querySelector('.message-edit-input');
  
  const newMessage = textarea.value.trim();
  
  if (newMessage) {
    // Update the message content
    messageContent.textContent = newMessage;
    
    // Hide edit form and show updated content
    editForm.classList.remove('active');
    messageContent.style.display = 'block';
    
    // Remove all assistant messages after this user message
    let nextElement = messageElement.nextElementSibling;
    while (nextElement) {
      const elementToRemove = nextElement;
      nextElement = nextElement.nextElementSibling;
      
      if (elementToRemove.classList.contains('assistant-message')) {
        elementToRemove.remove();
      } else {
        break; // Stop at the next user message
      }
    }
    
    // Send the edited message to get a new AI response
    handleAssistantMessage(newMessage);
  }
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function formatAIResponse(message) {
  // Basic formatting for AI responses
  let formatted = escapeHtml(message);
  
  // Convert line breaks to proper HTML
  formatted = formatted.replace(/\n\n/g, '</p><p>');
  formatted = formatted.replace(/\n/g, '<br>');
  
  // Wrap in paragraphs if not already
  if (!formatted.includes('<p>')) {
    formatted = '<p>' + formatted + '</p>';
  }
  
  // Format lists (basic implementation)
  formatted = formatted.replace(/^- (.+)$/gm, '<li>$1</li>');
  formatted = formatted.replace(/(<li>.*<\/li>)/s, '<ul>$1</ul>');
  
  // Format numbered lists
  formatted = formatted.replace(/^\d+\. (.+)$/gm, '<li>$1</li>');
  
  // Format bold text
  formatted = formatted.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  
  // Format italic text
  formatted = formatted.replace(/\*(.+?)\*/g, '<em>$1</em>');
  
  return formatted;
}

// Make functions globally available
window.editMessage = editMessage;
window.cancelEdit = cancelEdit;
window.saveEditedMessage = saveEditedMessage;

// Export necessary functions and variables for other modules
export {
  map,
  currentLocationInfo,
  currentForecast,
  useMetric,
  identifyRegion,
  updateLocationInfo,
  displayEmbeddedWeather,
  displayForecast,
  addAssistantMessage
};

//** Additional Helper Functions */
//** Additional Utility Functions */
// Analyze weather conditions to generate ratings for running and biking
function analyzeConditions(factors, standardData) {
  // Analyze each factor
  const tempRating = analyzeTemperature(factors.temperature.celsius, standardData);
  const precipRating = analyzePrecipitation(factors.precipitation, standardData);
  const windRating = analyzeWindSpeed(factors.wind_speed.kmh, standardData);
  const humidityRating = analyzeHumidity(factors.humidity, standardData);
  const uvRating = analyzeUVIndex(factors.uv_index, standardData);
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
  if (percentage >= 75) {
    rating = "Good";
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

// Date helpers
function getDayOfYear(date) {
  const start = new Date(date.getFullYear(), 0, 0);
  const diff = date - start;
  const oneDay = 1000 * 60 * 60 * 24;
  return Math.floor(diff / oneDay);
}

function formatTimeString(hourDecimal) {
  const hour = Math.floor(hourDecimal);
  const minute = Math.floor((hourDecimal - hour) * 60);
  return `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')} local`;
}
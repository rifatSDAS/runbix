RunBiX/
│
├── backend/                     # Flask backend
│   ├── services/                # External services
│   │   ├── ai_service.py        # Ollama AI client
│   │   ├── map_service.py       # Leaflet map service
│   │   ├── routing_service.py   # Routing service
│   │   └── weather_service.py   # Weather API client
│   ├── utils/                   # Utility functions
│   │   ├── forecast.py          # Algorithm implementation
│   │   └── geo_utils.py         # Geospatial utilities
│   ├── __init__.py              # Initialize Flask app
│   └── app.py                   # Main Flask application
│
├── data/                        # Data files
│   ├── routing_config.json      # Routing configuration data
│   └── standard_data.json       # Standard condition data
│
├── docs/                        # Documentation
│   └── ORS_API_REFERENCE.md     # ORS API reference
│
├── public/                      # Static files
│   ├── assets/                  # Images and other assets
│   │   ├── RunBiX_Dashboard.png
│   │   ├── RunBiX_logo.png
│   │   └── RunBiX_logoX.png
│   ├── favicon.ico
│   └── index.html               # Main HTML template
│
├── src/                         # Source files
│   ├── components/              # JS components
│   │   ├── map/                 # Map components
│   │   │   ├── CustomFullscreenControl.css
│   │   │   └── CustomFullscreenControl.js
│   │   └── routing/             # Routing components
│   │       ├── ElevationProfile.js
│   │       ├── RouteEditor.js
│   │       ├── RouteExporter.js
│   │       └── RoutePlanner.js
│   ├── js/
│   │   └── main.js              # Main JS file
│   ├── styles/                  # CSS styles
│   │   └── app.css
│   ├── utils/                   # Frontend utilities
│   │   ├── apiClient.js         # API client for backend
│   │   └── mockData.js          # Mock data for testing
│   └── index.js                 # Entry point
│
├── tests/                       # Tests
│   ├── backend/                 # Backend tests
│   └── frontend/                # Frontend tests
│
├── .env                         # Environment variables
├── .gitignore                   # Git ignore file
├── backend.log                  # Backend log file
├── client_only_v1.html          # Client only HTML (v1)
├── client_only_v2.html          # Client only HTML (v2)
├── client_only_v3.html          # Client only HTML (v3)
├── index-old.html               # Old index HTML
├── landing_page.html            # Landing page HTML
├── package.json                 # Node.js dependencies
├── package-lock.json            # Node.js lock file
├── project.md                   # Project structure
├── README.md                    # Project documentation
├── requirements.txt             # Python dependencies
├── ROUTING_FEATURE.md           # Routing feature documentation
├── test.js                      # JS test file
├── test_ors_api.py              # ORS API test file
└── webpack.config.js            # Webpack configuration
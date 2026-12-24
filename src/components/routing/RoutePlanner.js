/**
 * RoutePlanner.js
 * Main routing UI component for RunBiX
 */

import L from 'leaflet';
import 'leaflet-routing-machine';
import 'leaflet-routing-machine/dist/leaflet-routing-machine.css';
import polyline from 'polyline';
import { RouteEditor } from './RouteEditor';
import { ElevationProfile } from './ElevationProfile';
import { RouteExporter } from './RouteExporter';
import { resolveAIStart, NO_START_MESSAGE } from './aiStart';

function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

export class RoutePlanner {
    constructor(map, apiClient) {
        this.map = map;
        this.apiClient = apiClient;
        this.currentRoute = null;
        this.routeLayer = null;
        this.markers = [];
        this.elevationOpen = false;
        this.activityType = 'road_running';
        this.profiles = {};
        this.savedRoutes = this.loadSavedRoutes();
        
        // Initialize enhanced components
        this.routeEditor = new RouteEditor(map, this.onRouteEdited.bind(this));
        this.elevationProfile = new ElevationProfile(map);
        this.routeExporter = new RouteExporter();
        
        this.init();
    }
    
    async init() {
        // Load activity profiles from backend
        try {
            const response = await fetch('/api/routing/profiles');
            const data = await response.json();
            this.profiles = data.profiles || {};
            console.log('Loaded routing profiles:', Object.keys(this.profiles));
        } catch (error) {
            console.error('Failed to load routing profiles:', error);
        }
        
        this.createRoutingPanel();
    }
    
    createRoutingPanel() {
        // Create routing control panel with redesigned layout
        const panelHTML = `
            <div id="routing-panel" class="routing-panel">
                <div class="routing-header">
                    <h4>Route Planner</h4>
                    <button id="close-routing" class="close-btn">&times;</button>
                </div>
                
                <div class="routing-body">
                    <!-- Activity Type Selection -->
                    <div class="form-group">
                        <label>Activity Type</label>
                        <select id="activity-type" class="form-control">
                            <option value="road_running">Road Running</option>
                            <option value="trail_running">Trail Running</option>
                            <option value="road_biking">Road Biking</option>
                            <option value="mountain_biking">Mountain Biking</option>
                            <option value="gravel_biking">Gravel Biking</option>
                        </select>
                    </div>
                    
                    <!-- Start Point -->
                    <div class="form-group">
                        <label>Start Point</label>
                        <div class="input-group">
                            <input type="text" id="start-point" class="form-control" placeholder="Click map or enter coordinates" readonly>
                            <button id="pick-start" class="btn btn-sm btn-pick">Pick on Map</button>
                        </div>
                        <input type="hidden" id="start-lat">
                        <input type="hidden" id="start-lon">
                    </div>
                    
                    <!-- End Point -->
                    <div class="form-group">
                        <label>End Point</label>
                        <div class="input-group">
                            <input type="text" id="end-point" class="form-control" placeholder="Click map or enter coordinates" readonly>
                            <button id="pick-end" class="btn btn-sm btn-pick">Pick on Map</button>
                        </div>
                        <input type="hidden" id="end-lat">
                        <input type="hidden" id="end-lon">
                    </div>
                    
                    <!-- Waypoints -->
                    <div class="form-group">
                        <label>Waypoints (Optional)</label>
                        <div id="waypoints-list"></div>
                        <button id="add-waypoint" class="btn btn-sm btn-add">+ Add Waypoint</button>
                    </div>
                    
                    <!-- Calculate Route Button -->
                    <button id="plan-route-btn" class="btn btn-calculate btn-block">🗺️ Calculate Route</button>
                    
                    <!-- AI Route Planning Section -->
                    <div class="ai-route-section">
                        <div class="section-divider">
                            <span>OR</span>
                        </div>
                        <label>🤖 AI Route Assistant</label>
                        <div class="ai-hint">
                            💡 Pick a start point, then describe your route (e.g., "10km road run"). Use full units like "km" or "mi" (shorthand "10k" may not work).<br>
                            ⚠️ Generated routes are approximate - actual distance may vary by ±20-30% due to geography and available roads.
                        </div>
                        <div class="ai-input-group">
                            <textarea id="ai-route-input" class="form-control ai-input" 
                                placeholder="e.g., Plan a 10km road run from here, or suggest a 20km cycling route"
                                rows="2"></textarea>
                            <button id="ai-plan-route-btn" class="btn btn-ai btn-block">🤖 Calculate Route with AI</button>
                        </div>
                        <div id="ai-route-response" class="ai-response" style="display: none;"></div>
                    </div>
                    
                    <!-- Route Summary Section (collapsible) -->
                    <details id="route-summary-section" class="route-section" style="display: none;" open>
                        <summary class="section-heading-toggle">Route Summary</summary>
                        <div class="route-summary-content">
                            <div id="route-stats" class="route-stats"></div>
                        
                        <!-- Turn-by-Turn Directions -->
                        <details class="route-instructions-details" open>
                            <summary>Turn-by-Turn Directions</summary>
                            <div id="route-instructions" class="route-instructions"></div>
                        </details>
                        
                        <!-- Edit Route Actions -->
                        <div class="route-actions">
                            <button id="edit-route" class="btn btn-sm btn-edit">✏️ Edit Route</button>
                            <button id="save-edit" class="btn btn-sm btn-success" style="display: none;">💾 Save Edit</button>
                            <button id="save-route" class="btn btn-sm btn-warning">💾 Save Route</button>
                        </div>
                        </div>
                    </details>
                    
                    <!-- Saved Routes Section -->
                    <details class="route-section saved-routes-section">
                        <summary id="saved-routes-summary">Saved Routes (0)</summary>
                        <div id="saved-routes-list" class="saved-routes-list"></div>
                    </details>
                    
                    <!-- Elevation Section (in shaded box) -->
                    <div id="elevation-section" class="route-section" style="display: none;">
                        <h5 class="section-heading">Elevation Profile</h5>
                        <button id="show-elevation" class="btn btn-elevation btn-block">📊 Show Elevation Profile</button>
                        <div id="elevation-profile-container" class="elevation-profile-inline"></div>
                    </div>
                    
                    <!-- Export Section (in shaded box) -->
                    <div id="export-section" class="route-section" style="display: none;">
                        <h5 class="section-heading">Export Route</h5>
                        <div class="export-buttons">
                            <button id="export-gpx" class="btn btn-sm btn-export">GPX</button>
                            <button id="export-kml" class="btn btn-sm btn-export">KML</button>
                            <button id="export-geojson" class="btn btn-sm btn-export">GeoJSON</button>
                        </div>
                    </div>
                    
                    <!-- Clear Route Section (in shaded box) -->
                    <div id="clear-section" class="route-section" style="display: none;">
                        <button id="clear-route" class="btn btn-danger btn-block">Clear Route</button>
                    </div>
                </div>
            </div>
        `;
        
        // Add panel to map container (not body) so it's visible in fullscreen
        const panelDiv = document.createElement('div');
        panelDiv.innerHTML = panelHTML;
        const mapContainer = document.getElementById('map');
        if (mapContainer) {
            mapContainer.appendChild(panelDiv);
        } else {
            document.body.appendChild(panelDiv);
        }
        
        // Prevent map interactions when interacting with the routing panel
        const routingPanel = document.getElementById('routing-panel');
        if (routingPanel) {
            // Disable map click/drag/zoom when mouse is over the panel
            L.DomEvent.disableClickPropagation(routingPanel);
            L.DomEvent.disableScrollPropagation(routingPanel);
        }
        
        this.attachEventListeners();
    }
    
    attachEventListeners() {
        // Activity type change
        document.getElementById('activity-type').addEventListener('change', (e) => {
            this.activityType = e.target.value;
            console.log('Activity type changed to:', this.activityType);
        });
        
        // Pick start point
        document.getElementById('pick-start').addEventListener('click', () => {
            this.pickPointOnMap('start');
        });
        
        // Pick end point
        document.getElementById('pick-end').addEventListener('click', () => {
            this.pickPointOnMap('end');
        });
        
        // Add waypoint
        document.getElementById('add-waypoint').addEventListener('click', () => {
            this.addWaypointInput();
        });
        
        // Plan route
        document.getElementById('plan-route-btn').addEventListener('click', () => {
            this.planRoute();
        });
        
        // Clear route
        document.getElementById('clear-route').addEventListener('click', () => {
            this.clearRoute();
        });
        
        // Export GPX
        document.getElementById('export-gpx').addEventListener('click', () => {
            this.exportRoute('gpx');
        });
        
        // Export KML
        document.getElementById('export-kml').addEventListener('click', () => {
            this.exportRoute('kml');
        });
        
        // Export GeoJSON
        document.getElementById('export-geojson').addEventListener('click', () => {
            this.exportRoute('geojson');
        });
        
        // Edit route
        document.getElementById('edit-route').addEventListener('click', () => {
            this.toggleRouteEditing();
        });
        
        // Save edit
        document.getElementById('save-edit').addEventListener('click', () => {
            this.saveEditedRoute();
        });
        
        // Show elevation
        document.getElementById('show-elevation').addEventListener('click', () => {
            this.toggleElevation();
        });
        
        // Save route
        document.getElementById('save-route').addEventListener('click', () => {
            this.saveCurrentRoute();
        });
        
        // AI route planning
        document.getElementById('ai-plan-route-btn').addEventListener('click', () => {
            this.aiPlanRoute();
        });
        
        // Allow Enter key in AI input
        document.getElementById('ai-route-input').addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.aiPlanRoute();
            }
        });
        
        // Close panel
        document.getElementById('close-routing').addEventListener('click', () => {
            this.hidePanel();
        });
    }
    
    pickPointOnMap(type) {
        // Enable map click to pick point. The flag keeps this click from
        // changing the selected location (see the map click handler in index.js).
        this.map.getContainer().style.cursor = 'crosshair';
        this.map._routePicking = true;
        
        const clickHandler = (e) => {
            const lat = e.latlng.lat.toFixed(6);
            const lon = e.latlng.lng.toFixed(6);
            
            if (type === 'start') {
                document.getElementById('start-point').value = `${lat}, ${lon}`;
                document.getElementById('start-lat').value = lat;
                document.getElementById('start-lon').value = lon;
                
                // Add marker
                this.addMarker(e.latlng, 'Start', 'green');
            } else if (type === 'end') {
                document.getElementById('end-point').value = `${lat}, ${lon}`;
                document.getElementById('end-lat').value = lat;
                document.getElementById('end-lon').value = lon;
                
                // Add marker
                this.addMarker(e.latlng, 'End', 'red');
            }
            
            // Remove click handler
            this.map.off('click', clickHandler);
            this.map._routePicking = false;
            this.map.getContainer().style.cursor = '';
        };
        
        this.map.on('click', clickHandler);
    }
    
    addMarker(latlng, label, color) {
        // Remove existing marker of same type from both map and array
        this.markers.filter(m => m.options.title === label).forEach(m => this.map.removeLayer(m));
        this.markers = this.markers.filter(m => m.options.title !== label);
        
        const marker = L.marker(latlng, {
            title: label,
            icon: L.divIcon({
                className: 'route-marker',
                html: `<div style="background: ${color}; color: white; padding: 5px; border-radius: 50%; width: 30px; height: 30px; display: flex; align-items: center; justify-content: center;">${label.charAt(0)}</div>`
            })
        }).addTo(this.map);
        
        this.markers.push(marker);
    }
    
    addWaypointInput() {
        const waypointsList = document.getElementById('waypoints-list');
        const index = waypointsList.children.length;
        
        const waypointHTML = `
            <div class="waypoint-item" data-index="${index}">
                <input type="text" class="form-control waypoint-input" placeholder="Waypoint ${index + 1}" readonly>
                <button class="btn btn-sm btn-primary pick-waypoint">Pick</button>
                <button class="btn btn-sm btn-danger remove-waypoint">Remove</button>
                <input type="hidden" class="waypoint-lat">
                <input type="hidden" class="waypoint-lon">
            </div>
        `;
        
        waypointsList.insertAdjacentHTML('beforeend', waypointHTML);
        
        // Attach event listeners to new waypoint
        const waypointItem = waypointsList.lastElementChild;
        waypointItem.querySelector('.pick-waypoint').addEventListener('click', () => {
            this.pickWaypointOnMap(index);
        });
        waypointItem.querySelector('.remove-waypoint').addEventListener('click', () => {
            // Remove the map marker for this waypoint
            const label = `WP${index + 1}`;
            this.markers.filter(m => m.options.title === label).forEach(m => this.map.removeLayer(m));
            this.markers = this.markers.filter(m => m.options.title !== label);
            waypointItem.remove();
        });
    }
    
    pickWaypointOnMap(index) {
        this.map.getContainer().style.cursor = 'crosshair';
        this.map._routePicking = true;
        
        const clickHandler = (e) => {
            const lat = e.latlng.lat.toFixed(6);
            const lon = e.latlng.lng.toFixed(6);
            
            const waypointItem = document.querySelector(`.waypoint-item[data-index="${index}"]`);
            waypointItem.querySelector('.waypoint-input').value = `${lat}, ${lon}`;
            waypointItem.querySelector('.waypoint-lat').value = lat;
            waypointItem.querySelector('.waypoint-lon').value = lon;
            
            this.addMarker(e.latlng, `WP${index + 1}`, 'blue');
            
            this.map.off('click', clickHandler);
            this.map._routePicking = false;
            this.map.getContainer().style.cursor = '';
        };
        
        this.map.on('click', clickHandler);
    }
    
    async planRoute() {
        const startLat = parseFloat(document.getElementById('start-lat').value);
        const startLon = parseFloat(document.getElementById('start-lon').value);
        const endLat = parseFloat(document.getElementById('end-lat').value);
        const endLon = parseFloat(document.getElementById('end-lon').value);
        
        console.log('Planning route with:', { startLat, startLon, endLat, endLon });
        
        if (isNaN(startLat) || isNaN(startLon) || isNaN(endLat) || isNaN(endLon)) {
            alert('Please select both start and end points');
            return;
        }
        
        // Get waypoints
        const waypoints = [];
        document.querySelectorAll('.waypoint-item').forEach(item => {
            const lat = parseFloat(item.querySelector('.waypoint-lat').value);
            const lon = parseFloat(item.querySelector('.waypoint-lon').value);
            if (lat && lon) {
                waypoints.push({ lat, lon });
            }
        });
        
        // Show loading
        const planBtn = document.getElementById('plan-route-btn');
        const originalText = planBtn.textContent;
        planBtn.textContent = 'Planning...';
        planBtn.disabled = true;
        
        try {
            const response = await fetch('/api/routing/plan', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    start: { lat: startLat, lon: startLon },
                    end: { lat: endLat, lon: endLon },
                    activity_type: this.activityType,
                    waypoints: waypoints.length > 0 ? waypoints : undefined
                })
            });
            
            const data = await response.json();
            
            if (data.error) {
                alert('Error: ' + data.error);
                return;
            }
            
            this.clearAIResponse();
            this.displayRoute(data);
            
        } catch (error) {
            console.error('Error planning route:', error);
            alert('Failed to plan route: ' + error.message);
        } finally {
            planBtn.textContent = originalText;
            planBtn.disabled = false;
        }
    }
    
    displayRoute(routeData) {
        // Clear existing route
        if (this.routeLayer) {
            this.map.removeLayer(this.routeLayer);
        }
        
        // Create GeoJSON layer from route geometry
        this.routeLayer = L.geoJSON(routeData.geometry, {
            style: {
                color: routeData.color || '#3498db',
                weight: 4,
                opacity: 0.7
            }
        }).addTo(this.map);
        
        // Fit map to route
        this.map.fitBounds(this.routeLayer.getBounds(), { padding: [50, 50] });
        
        // Store current route data
        this.currentRoute = routeData;
        
        // Display route info
        this.displayRouteInfo(routeData);

        // An open elevation profile follows the new route; a closed one stays closed
        this.refreshElevation();
    }

    clearAIResponse() {
        const div = document.getElementById('ai-route-response');
        if (div) {
            div.innerHTML = '';
            div.style.display = 'none';
        }
    }

    setElevationOpen(open) {
        const elevBtn = document.getElementById('show-elevation');
        const container = document.getElementById('elevation-profile-container');
        this.elevationOpen = !!open;
        if (container) {
            container.style.display = open ? 'block' : 'none';
            if (!open) container.innerHTML = '';
        }
        if (elevBtn) {
            elevBtn.textContent = open ? '📊 Hide Elevation Profile' : '📊 Show Elevation Profile';
            if (open) elevBtn.classList.add('active');
            else elevBtn.classList.remove('active');
        }
    }

    refreshElevation() {
        if (!this.elevationOpen || !this.currentRoute) return;
        const container = document.getElementById('elevation-profile-container');
        if (container) {
            this.elevationProfile.showProfileInline(container, this.currentRoute);
        }
    }
    
    displayRouteInfo(routeData) {
        const statsHTML = `
            <p><strong>Distance:</strong> ${routeData.distance_km.toFixed(2)} km</p>
            <p><strong>Duration:</strong> ${routeData.duration_minutes.toFixed(0)} min</p>
            ${routeData.elevation_gain_m ? `<p><strong>Elevation Gain:</strong> ${Math.round(routeData.elevation_gain_m)} m</p>` : ''}
            ${routeData.elevation_loss_m ? `<p><strong>Elevation Loss:</strong> ${Math.round(routeData.elevation_loss_m)} m</p>` : ''}
            <p><strong>Provider:</strong> ${routeData.provider}</p>
            ${routeData.note ? `<p class="text-muted"><small>${routeData.note}</small></p>` : ''}
        `;
        
        document.getElementById('route-stats').innerHTML = statsHTML;
        
        // Display turn-by-turn instructions
        this.displayInstructions(routeData.instructions || []);
        
        // Update saved routes list
        this.updateSavedRoutesList();
        
        // Show all route sections
        document.getElementById('route-summary-section').style.display = 'block';
        document.getElementById('elevation-section').style.display = 'block';
        document.getElementById('export-section').style.display = 'block';
        document.getElementById('clear-section').style.display = 'block';
    }
    
    displayInstructions(instructions) {
        const instructionsDiv = document.getElementById('route-instructions');
        if (!instructionsDiv) return;
        
        if (!instructions || instructions.length === 0) {
            instructionsDiv.innerHTML = '<p class="text-muted"><small>No turn-by-turn directions available</small></p>';
            return;
        }
        
        // Filter out instructions with 0.0km distance (too short to matter)
        const significantInstructions = instructions.filter(instr => instr.distance_m >= 10);
        
        if (significantInstructions.length === 0) {
            instructionsDiv.innerHTML = '<p class="text-muted"><small>No significant directions available</small></p>';
            return;
        }
        
        instructionsDiv.innerHTML = significantInstructions.map((instr, idx) => `
            <div class="instruction-item">
                <div class="instruction-icon">${idx + 1}</div>
                <div class="instruction-text">${instr.text}</div>
                <div class="instruction-distance">${(instr.distance_m / 1000).toFixed(1)}km</div>
            </div>
        `).join('');
    }
    
    clearRoute(keepStart = false) {
        // Disable route editing if active
        if (this.routeEditor && this.routeEditor.isEditing) {
            this.routeEditor.disableEditing();
            const editBtn = document.getElementById('edit-route');
            if (editBtn) {
                editBtn.textContent = '✏️ Edit';
                editBtn.classList.remove('active');
            }
        }
        
        // Remove route layer
        if (this.routeLayer) {
            this.map.removeLayer(this.routeLayer);
            this.routeLayer = null;
        }
        
        // Remove markers (keep the Start marker when keepStart is set)
        const keep = keepStart ? this.markers.filter(m => m.options.title === 'Start') : [];
        this.markers.filter(m => !keep.includes(m)).forEach(m => this.map.removeLayer(m));
        this.markers = keep;
        
        // Hide elevation profile
        if (this.elevationProfile) {
            this.elevationProfile.hide();
            this.elevationProfile.clear();
        }
        this.setElevationOpen(false);
        if (!keepStart) {
            this.clearAIResponse();
        }
        
        // Clear inputs
        if (!keepStart) {
            document.getElementById('start-point').value = '';
            document.getElementById('start-lat').value = '';
            document.getElementById('start-lon').value = '';
        }
        document.getElementById('end-point').value = '';
        document.getElementById('end-lat').value = '';
        document.getElementById('end-lon').value = '';
        document.getElementById('waypoints-list').innerHTML = '';
        
        // Hide all route sections
        document.getElementById('route-summary-section').style.display = 'none';
        document.getElementById('elevation-section').style.display = 'none';
        document.getElementById('export-section').style.display = 'none';
        document.getElementById('clear-section').style.display = 'none';
        
        this.currentRoute = null;
    }
    
    exportRoute(format) {
        if (!this.currentRoute || !this.currentRoute.geometry) {
            alert('No route to export');
            return;
        }
        
        try {
            this.routeExporter.exportWithDialog(this.currentRoute, format);
        } catch (error) {
            console.error('Export failed:', error);
            alert(`Failed to export route: ${error.message}`);
        }
    }
    
    // ========================== ENHANCED UI METHODS ==========================
    
    toggleRouteEditing() {
        const editBtn = document.getElementById('edit-route');
        const saveEditBtn = document.getElementById('save-edit');
        
        if (!this.routeEditor.isEditing) {
            this.routeEditor.enableEditing(this.routeLayer, this.currentRoute);
            editBtn.style.display = 'none';
            saveEditBtn.style.display = 'inline-block';
        }
    }
    
    saveEditedRoute() {
        // Get edited route data from route editor
        const editedRoute = this.routeEditor.exportEditedRoute();
        if (editedRoute) {
            // Preserve original route stats (distance, duration, etc.) and update geometry
            const updatedRoute = {
                ...this.currentRoute,
                geometry: editedRoute.geometry,
                waypoints: editedRoute.waypoints,
                isEdited: true
            };
            
            this.currentRoute = updatedRoute;
            this.routeEditor.disableEditing(true); // Skip restoring old route
            this.displayRoute(updatedRoute);
            
            const editBtn = document.getElementById('edit-route');
            const saveEditBtn = document.getElementById('save-edit');
            editBtn.style.display = 'inline-block';
            saveEditBtn.style.display = 'none';
            
            alert('Route edits saved!');
        }
    }
    
    toggleElevation() {
        const container = document.getElementById('elevation-profile-container');
        
        if (!container) {
            alert('Elevation profile container not available');
            return;
        }
        
        if (!this.elevationOpen) {
            this.setElevationOpen(true);
            this.refreshElevation();
        } else {
            this.elevationProfile.clear();
            this.setElevationOpen(false);
        }
    }
    
    onRouteEdited(editData) {
        console.log('Route edited:', editData.type);
        
        // Here you could re-calculate the route with new waypoints
        // For now, just log the event
        if (editData.type === 'waypoint_moved' || editData.type === 'waypoint_added') {
            console.log('New waypoints:', editData.waypoints);
            // Optionally trigger route recalculation
        }
    }
    
    saveCurrentRoute() {
        if (!this.currentRoute) {
            alert('No route to save');
            return;
        }
        
        const routeName = prompt('Enter a name for this route:', 
            `${this.currentRoute.activity_type} - ${new Date().toLocaleDateString()}`);
        
        if (!routeName) return;
        
        const savedRoute = {
            id: Date.now(),
            name: routeName,
            date: new Date().toISOString(),
            ...this.currentRoute
        };
        
        this.savedRoutes.push(savedRoute);
        this.saveSavedRoutes();
        this.updateSavedRoutesList();
        
        alert(`Route "${routeName}" saved successfully!`);
    }
    
    loadSavedRoutes() {
        try {
            const saved = localStorage.getItem('runbix_saved_routes');
            return saved ? JSON.parse(saved) : [];
        } catch (error) {
            console.error('Failed to load saved routes:', error);
            return [];
        }
    }
    
    saveSavedRoutes() {
        try {
            localStorage.setItem('runbix_saved_routes', JSON.stringify(this.savedRoutes));
        } catch (error) {
            console.error('Failed to save routes:', error);
        }
    }
    
    updateSavedRoutesList() {
        const listDiv = document.getElementById('saved-routes-list');
        const summaryEl = document.getElementById('saved-routes-summary');
        
        if (!listDiv) return;
        
        // Update summary count
        if (summaryEl) {
            summaryEl.textContent = `Saved Routes (${this.savedRoutes.length})`;
        }
        
        if (this.savedRoutes.length === 0) {
            listDiv.innerHTML = '<p class="text-muted"><small>No saved routes yet</small></p>';
            return;
        }
        
        listDiv.innerHTML = this.savedRoutes.map(route => `
            <div class="saved-route-item" data-route-id="${route.id}">
                <div class="saved-route-name">${route.name}</div>
                <div class="saved-route-details">
                    ${route.distance_km.toFixed(1)}km • ${route.activity_type}
                </div>
                <div class="saved-route-actions">
                    <button class="btn btn-sm btn-primary load-route" data-route-id="${route.id}">Load</button>
                    <button class="btn btn-sm btn-danger delete-route" data-route-id="${route.id}">Delete</button>
                </div>
            </div>
        `).join('');
        
        // Attach event listeners
        listDiv.querySelectorAll('.load-route').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const routeId = parseInt(e.target.dataset.routeId);
                this.loadRoute(routeId);
            });
        });
        
        listDiv.querySelectorAll('.delete-route').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const routeId = parseInt(e.target.dataset.routeId);
                this.deleteRoute(routeId);
            });
        });
    }
    
    loadRoute(routeId) {
        const route = this.savedRoutes.find(r => r.id === routeId);
        if (!route) {
            alert('Route not found');
            return;
        }
        
        const wasOpen = this.elevationOpen;
        this.clearRoute();
        if (wasOpen) this.setElevationOpen(true);
        this.displayRoute(route);
        alert(`Loaded route: ${route.name}`);
    }
    
    deleteRoute(routeId) {
        if (!confirm('Are you sure you want to delete this route?')) {
            return;
        }
        
        this.savedRoutes = this.savedRoutes.filter(r => r.id !== routeId);
        this.saveSavedRoutes();
        this.updateSavedRoutesList();
    }
    
    showPanel() {
        document.getElementById('routing-panel').style.display = 'block';
    }
    
    hidePanel() {
        document.getElementById('routing-panel').style.display = 'none';
    }
    
    togglePanel() {
        const panel = document.getElementById('routing-panel');
        // Check computed style to handle initial state (CSS has display: none by default)
        const isVisible = window.getComputedStyle(panel).display !== 'none';
        panel.style.display = isVisible ? 'none' : 'block';
    }
    
    // ========================== AI ROUTE PLANNING ==========================
    
    async aiPlanRoute() {
        const input = document.getElementById('ai-route-input').value.trim();
        const responseDiv = document.getElementById('ai-route-response');
        const aiButton = document.getElementById('ai-plan-route-btn');
        
        if (!input) {
            alert('Please enter a route request');
            return;
        }
        
        // Always start from the Start Point field, else the selected location.
        const start = resolveAIStart(
            {
                lat: document.getElementById('start-lat').value,
                lon: document.getElementById('start-lon').value
            },
            window.currentLocationInfo
        );
        if (!start) {
            responseDiv.style.display = 'block';
            responseDiv.innerHTML = `<div class="ai-error">${NO_START_MESSAGE}</div>`;
            return;
        }

        try {
            // Show loading state
            aiButton.disabled = true;
            aiButton.textContent = 'Planning...';
            responseDiv.style.display = 'block';
            responseDiv.innerHTML = '<div class="ai-loading">Analyzing your request and weather conditions...</div>';
            
            // An AI request replaces the manual route; the start point stays.
            const elevationWasOpen = this.elevationOpen;
            this.clearRoute(true);
            if (elevationWasOpen) this.setElevationOpen(true);
            this.addMarker(L.latLng(start.lat, start.lon), 'Start', 'green');
            document.getElementById('start-point').value = `${start.lat.toFixed(6)}, ${start.lon.toFixed(6)}`;
            document.getElementById('start-lat').value = start.lat;
            document.getElementById('start-lon').value = start.lon;

            const locationInfo = { lat: start.lat, lon: start.lon, name: start.name };
            const forecastData = this.getCurrentForecastData();
            
            console.log('Sending to AI:', { input, locationInfo, forecastData });
            
            // Import API client
            const { aiPlanRoute } = await import('../../utils/apiClient');
            
            // Call AI route planning API
            const result = await aiPlanRoute(input, locationInfo, forecastData);
            
            console.log('AI response:', result);
            
            if (result.error) {
                throw new Error(result.error);
            }
            
            // Display AI response
            this.displayAIRouteResponse(result);
            
            // Apply parsed parameters to form
            this.applyAIParsedParams(result.parsed_request);
            
            // If we have a suggested route, display it
            if (result.suggested_route && !result.suggested_route.error) {
                this.displayRoute(result.suggested_route);
            }
            
        } catch (error) {
            console.error('AI route planning error:', error);
            responseDiv.textContent = '';
            const errDiv = document.createElement('div');
            errDiv.className = 'ai-error';
            errDiv.textContent = error.message;
            responseDiv.appendChild(errDiv);
        } finally {
            // Reset button
            aiButton.disabled = false;
            aiButton.textContent = '🤖 Calculate Route with AI';
        }
    }
    
    displayAIRouteResponse(result) {
        const responseDiv = document.getElementById('ai-route-response');
        const { parsed_request, ai_explanation, weather_considerations, suggested_route } = result;
        
        let html = '<div class="ai-response-content">';
        
        // Brief confirmation message only
        if (ai_explanation && ai_explanation.length < 150) {
            html += `<div class="ai-explanation-brief">
                ${escapeHtml(ai_explanation)}
            </div>`;
        }
        
        // Route Status
        if (suggested_route) {
            if (suggested_route.error) {
                html += `<div class="ai-route-status error">⚠️ Route generation failed: ${escapeHtml(suggested_route.error)}</div>`;
            } else {
                html += `<div class="ai-route-status success">✅ Route displayed on map (${suggested_route.distance_km?.toFixed(2) || 'N/A'} km)</div>`;
            }
        } else {
            html += `<div class="ai-route-status error">⚠️ No route was returned.</div>`;
        }
        
        html += '</div>';
        
        responseDiv.innerHTML = html;
    }
    
    applyAIParsedParams(parsedRequest) {
        console.log('Applying AI parsed params:', parsedRequest);
        
        // Set activity type
        if (parsedRequest.activity_type) {
            const activitySelect = document.getElementById('activity-type');
            activitySelect.value = parsedRequest.activity_type;
            this.activityType = parsedRequest.activity_type;
        }
        
        // Set start point if available
        if (parsedRequest.start_point && parsedRequest.start_point.length === 2) {
            const [lat, lon] = parsedRequest.start_point;
            document.getElementById('start-lat').value = lat;
            document.getElementById('start-lon').value = lon;
            document.getElementById('start-point').value = `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
            
            console.log('Set start point:', lat, lon);
            
            // Add marker
            this.addMarker(L.latLng(lat, lon), 'Start', 'green');
        }
        
        // A loop ends at the start point: leave End empty so it can be picked by hand.
        // Only a named destination is written to the End Point.
        const start = parsedRequest.start_point;
        const end = parsedRequest.end_point;
        const isLoop = !end || end.length !== 2 ||
            (start && end[0] === start[0] && end[1] === start[1]);
        if (!isLoop) {
            const [lat, lon] = end;
            document.getElementById('end-lat').value = lat;
            document.getElementById('end-lon').value = lon;
            document.getElementById('end-point').value = `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
            this.addMarker(L.latLng(lat, lon), 'End', 'red');
        }
    }
    
    getCurrentLocationInfo() {
        // Try to get location from global state or map center
        if (window.currentLocationInfo) {
            return window.currentLocationInfo;
        }
        
        // Fallback to map center
        const center = this.map.getCenter();
        return {
            lat: center.lat,
            lon: center.lng,
            name: 'Current location'
        };
    }
    
    getCurrentForecastData() {
        // Try to get forecast from global state
        if (window.currentForecast) {
            return window.currentForecast;
        }
        
        return [];
    }
    
    formatActivityType(activityType) {
        const typeMap = {
            'road_running': 'Road Running',
            'trail_running': 'Trail Running',
            'road_biking': 'Road Biking',
            'mountain_biking': 'Mountain Biking',
            'gravel_biking': 'Gravel Biking'
        };
        
        return typeMap[activityType] || activityType;
    }
}


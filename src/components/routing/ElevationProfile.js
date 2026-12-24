/**
 * ElevationProfile.js
 * Elevation chart visualization for routes
 */

import L from 'leaflet';
// Note: leaflet.elevation might not be available, using fallback chart
// import 'leaflet.elevation';
// import 'leaflet.elevation/dist/Leaflet.Elevation-0.0.2.css';

export class ElevationProfile {
    constructor(map, containerId = 'elevation-profile') {
        this.map = map;
        this.containerId = containerId;
        this.elevationControl = null;
        this.currentRoute = null;
    }
    
    /**
     * Initialize elevation control
     */
    init() {
        // Create container if it doesn't exist
        let container = document.getElementById(this.containerId);
        if (!container) {
            container = document.createElement('div');
            container.id = this.containerId;
            container.className = 'elevation-profile-container';
            document.body.appendChild(container);
        }
        
        // Initialize Leaflet.Elevation control (if available)
        if (L.control.elevation) {
            this.elevationControl = L.control.elevation({
                position: "bottomright",
                theme: "steelblue-theme",
                width: 600,
                height: 175,
                margins: {
                    top: 10,
                    right: 20,
                    bottom: 30,
                    left: 50
                },
                useHeightIndicator: true,
                interpolation: "linear",
                hoverNumber: {
                    decimalsX: 2,
                    decimalsY: 0,
                    formatter: undefined
                },
                xTicks: undefined,
                yTicks: undefined,
                collapsed: false,
                imperial: false
            }).addTo(this.map);
            
            console.log('Elevation control initialized');
        } else {
            console.warn('Leaflet.Elevation not available, using fallback');
            this.createFallbackChart();
        }
    }
    
    /**
     * Display elevation profile for a route
     */
    showProfile(routeData) {
        this.currentRoute = routeData;
        
        // Make sure container exists
        let container = document.getElementById(this.containerId);
        if (!container) {
            this.init();
            container = document.getElementById(this.containerId);
        }
        
        if (this.elevationControl && routeData.geometry) {
            // Clear previous data
            this.elevationControl.clear();
            
            // Add route geometry to elevation control
            const geoJsonLayer = L.geoJSON(routeData.geometry);
            this.elevationControl.addData(geoJsonLayer);
            
            console.log('Elevation profile displayed');
        } else {
            // Use fallback chart
            this.displayFallbackChart(routeData);
        }
    }
    
    /**
     * Display elevation profile inline within a container (for routing panel)
     */
    showProfileInline(container, routeData) {
        this.currentRoute = routeData;
        
        if (!container || !routeData.geometry) {
            console.warn('Cannot display inline elevation: missing container or geometry');
            return;
        }
        
        // Extract elevation data from geometry
        const coords = routeData.geometry.coordinates;
        const elevations = coords.map(coord => coord[2] || 0); // Z-coordinate
        
        // If no elevation data available
        if (elevations.every(e => e === 0 || e === null || e === undefined)) {
            container.innerHTML = `
                <div class="elevation-no-data">
                    <p>⚠️ No elevation data available</p>
                    <p class="text-muted"><small>${routeData.note || 'Try using OpenRouteService for elevation data'}</small></p>
                </div>
            `;
            return;
        }
        
        // Create inline chart
        container.innerHTML = `
            <div class="elevation-chart-inline">
                <canvas id="elevation-canvas-inline" width="400" height="150"></canvas>
                <div id="elevation-stats-inline" class="elevation-stats"></div>
            </div>
        `;
        
        const canvas = document.getElementById('elevation-canvas-inline');
        const ctx = canvas ? canvas.getContext('2d') : null;
        
        if (!ctx) {
            console.warn('Cannot get canvas context');
            return;
        }
        
        // Draw elevation chart
        this.drawElevationChartInline(ctx, canvas, elevations, routeData);
    }
    
    /**
     * Draw inline elevation chart
     */
    drawElevationChartInline(ctx, canvas, elevations, routeData) {
        const width = canvas.width;
        const height = canvas.height;
        const padding = { top: 15, right: 15, bottom: 25, left: 40 };
        const chartWidth = width - padding.left - padding.right;
        const chartHeight = height - padding.top - padding.bottom;
        
        // Get min/max elevations
        const minElev = Math.min(...elevations);
        const maxElev = Math.max(...elevations);
        const elevRange = maxElev - minElev;
        
        // Clear canvas
        ctx.clearRect(0, 0, width, height);
        
        // Draw background
        ctx.fillStyle = '#f8f9fa';
        ctx.fillRect(0, 0, width, height);
        
        // Draw axes
        ctx.strokeStyle = '#666';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padding.left, padding.top);
        ctx.lineTo(padding.left, height - padding.bottom);
        ctx.lineTo(width - padding.right, height - padding.bottom);
        ctx.stroke();
        
        // Draw elevation profile
        ctx.strokeStyle = '#004d40';
        ctx.fillStyle = 'rgba(0, 77, 64, 0.2)';
        ctx.lineWidth = 2;
        
        ctx.beginPath();
        elevations.forEach((elev, i) => {
            const x = padding.left + (i / (elevations.length - 1)) * chartWidth;
            const y = height - padding.bottom - ((elev - minElev) / elevRange) * chartHeight;
            
            if (i === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        });
        
        // Fill under line
        ctx.lineTo(width - padding.right, height - padding.bottom);
        ctx.lineTo(padding.left, height - padding.bottom);
        ctx.closePath();
        ctx.fill();
        
        // Stroke line
        ctx.beginPath();
        elevations.forEach((elev, i) => {
            const x = padding.left + (i / (elevations.length - 1)) * chartWidth;
            const y = height - padding.bottom - ((elev - minElev) / elevRange) * chartHeight;
            
            if (i === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        });
        ctx.stroke();
        
        // Draw Y-axis labels (elevation)
        ctx.fillStyle = '#333';
        ctx.font = '10px Arial';
        ctx.textAlign = 'right';
        ctx.fillText(`${Math.round(maxElev)}m`, padding.left - 5, padding.top + 10);
        ctx.fillText(`${Math.round(minElev)}m`, padding.left - 5, height - padding.bottom);
        
        // Draw X-axis labels (distance)
        if (routeData && routeData.distance_km) {
            const totalDistance = routeData.distance_km;
            ctx.textAlign = 'center';
            ctx.fillText('0km', padding.left, height - 5);
            ctx.fillText(`${(totalDistance / 2).toFixed(1)}km`, padding.left + chartWidth / 2, height - 5);
            ctx.fillText(`${totalDistance.toFixed(1)}km`, padding.left + chartWidth, height - 5);
        }
        
        // Display stats
        const statsContainer = document.getElementById('elevation-stats-inline');
        if (statsContainer && routeData) {
            statsContainer.innerHTML = `
                <div class="elev-stat"><strong>Gain:</strong> ${Math.round(routeData.elevation_gain_m || 0)}m</div>
                <div class="elev-stat"><strong>Loss:</strong> ${Math.round(routeData.elevation_loss_m || 0)}m</div>
                <div class="elev-stat"><strong>Range:</strong> ${Math.round(elevRange)}m</div>
            `;
        }
    }
    
    /**
     * Create fallback elevation chart (simple canvas-based)
     */
    createFallbackChart() {
        const container = document.getElementById(this.containerId);
        if (!container) return;
        
        container.innerHTML = `
            <div class="elevation-chart-fallback">
                <canvas id="elevation-canvas" width="600" height="175"></canvas>
                <div id="elevation-stats" class="elevation-stats"></div>
            </div>
        `;
        
        this.canvas = document.getElementById('elevation-canvas');
        this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
    }
    
    /**
     * Display elevation chart using fallback method
     */
    displayFallbackChart(routeData) {
        if (!this.ctx) {
            this.createFallbackChart();
        }
        
        if (!this.ctx || !routeData.geometry) {
            console.warn('Cannot display elevation chart');
            return;
        }
        
        // Extract elevation data from geometry (if available)
        const coords = routeData.geometry.coordinates;
        const elevations = coords.map(coord => coord[2] || 0); // Z-coordinate
        
        // If no elevation data, simulate it
        if (elevations.every(e => e === 0)) {
            this.displayNoElevationMessage(routeData);
            return;
        }
        
        // Draw chart
        this.drawElevationChart(elevations, routeData);
    }
    
    /**
     * Draw elevation chart on canvas
     */
    drawElevationChart(elevations, routeData) {
        const canvas = this.canvas;
        const ctx = this.ctx;
        
        const width = canvas.width;
        const height = canvas.height;
        const padding = { top: 20, right: 20, bottom: 30, left: 50 };
        const chartWidth = width - padding.left - padding.right;
        const chartHeight = height - padding.top - padding.bottom;
        
        // Clear canvas
        ctx.clearRect(0, 0, width, height);
        
        // Find min/max elevations
        const minElev = Math.min(...elevations);
        const maxElev = Math.max(...elevations);
        const elevRange = maxElev - minElev;
        
        // Scale functions
        const scaleX = (i) => padding.left + (i / (elevations.length - 1)) * chartWidth;
        const scaleY = (elev) => padding.top + chartHeight - ((elev - minElev) / elevRange) * chartHeight;
        
        // Draw axes
        ctx.strokeStyle = '#333';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padding.left, padding.top);
        ctx.lineTo(padding.left, height - padding.bottom);
        ctx.lineTo(width - padding.right, height - padding.bottom);
        ctx.stroke();
        
        // Draw elevation profile
        ctx.strokeStyle = routeData.color || '#3498db';
        ctx.fillStyle = routeData.color ? routeData.color + '40' : '#3498db40';
        ctx.lineWidth = 2;
        
        ctx.beginPath();
        ctx.moveTo(scaleX(0), scaleY(elevations[0]));
        
        elevations.forEach((elev, i) => {
            ctx.lineTo(scaleX(i), scaleY(elev));
        });
        
        // Fill area under curve
        ctx.lineTo(scaleX(elevations.length - 1), height - padding.bottom);
        ctx.lineTo(scaleX(0), height - padding.bottom);
        ctx.closePath();
        ctx.fill();
        
        // Draw line on top
        ctx.beginPath();
        ctx.moveTo(scaleX(0), scaleY(elevations[0]));
        elevations.forEach((elev, i) => {
            ctx.lineTo(scaleX(i), scaleY(elev));
        });
        ctx.stroke();
        
        // Draw labels
        ctx.fillStyle = '#333';
        ctx.font = '12px Arial';
        ctx.textAlign = 'right';
        ctx.fillText(`${Math.round(maxElev)}m`, padding.left - 5, padding.top + 15);
        ctx.fillText(`${Math.round(minElev)}m`, padding.left - 5, height - padding.bottom);
        
        // Display stats
        this.displayElevationStats(routeData);
    }
    
    /**
     * Display elevation statistics
     */
    displayElevationStats(routeData) {
        const statsDiv = document.getElementById('elevation-stats');
        if (!statsDiv) return;
        
        const hasElevation = routeData.elevation_gain_m !== null && routeData.elevation_gain_m !== undefined;
        
        if (!hasElevation) {
            statsDiv.innerHTML = '<p class="text-muted"><small>Elevation data not available</small></p>';
            return;
        }
        
        statsDiv.innerHTML = `
            <div class="elevation-stats-grid">
                <div class="stat-item">
                    <span class="stat-label">Elevation Gain:</span>
                    <span class="stat-value">${Math.round(routeData.elevation_gain_m || 0)}m</span>
                </div>
                <div class="stat-item">
                    <span class="stat-label">Elevation Loss:</span>
                    <span class="stat-value">${Math.round(routeData.elevation_loss_m || 0)}m</span>
                </div>
                <div class="stat-item">
                    <span class="stat-label">Total Climb:</span>
                    <span class="stat-value">${Math.round((routeData.elevation_gain_m || 0) + (routeData.elevation_loss_m || 0))}m</span>
                </div>
            </div>
        `;
    }
    
    /**
     * Display message when no elevation data available
     */
    displayNoElevationMessage(routeData) {
        if (!this.ctx) return;
        
        const canvas = this.canvas;
        const ctx = this.ctx;
        
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#f5f5f5';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        
        ctx.fillStyle = '#666';
        ctx.font = '14px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('Elevation data not available', canvas.width / 2, canvas.height / 2 - 10);
        ctx.font = '12px Arial';
        ctx.fillText(`Route provider: ${routeData.provider}`, canvas.width / 2, canvas.height / 2 + 10);
        
        this.displayElevationStats(routeData);
    }
    
    /**
     * Hide elevation profile
     */
    hide() {
        if (this.elevationControl) {
            this.elevationControl.clear();
        }
        
        const container = document.getElementById(this.containerId);
        if (container) {
            container.style.display = 'none';
            container.classList.remove('visible');
        }
    }
    
    /**
     * Show elevation profile
     */
    show() {
        let container = document.getElementById(this.containerId);
        if (!container) {
            this.init();
            container = document.getElementById(this.containerId);
        }
        
        if (container) {
            container.style.display = 'block';
            container.classList.add('visible');
        }
    }
    
    /**
     * Clear elevation profile
     */
    clear() {
        if (this.elevationControl) {
            this.elevationControl.clear();
        }

        // Elevation hover marker on the map, if one was drawn
        if (this.marker && this.map) {
            this.map.removeLayer(this.marker);
        }
        this.marker = null;

        // Inline chart and its gain / loss / range values
        const inline = document.getElementById('elevation-profile-container');
        if (inline) {
            inline.innerHTML = '';
        }
        
        if (this.ctx) {
            this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        }
        
        const statsDiv = document.getElementById('elevation-stats');
        if (statsDiv) {
            statsDiv.innerHTML = '';
        }
        
        this.currentRoute = null;
    }
    
    /**
     * Update elevation profile with new route data
     */
    update(routeData) {
        this.clear();
        this.showProfile(routeData);
    }
}

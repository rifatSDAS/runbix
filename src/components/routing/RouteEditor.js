/**
 * RouteEditor.js
 * Interactive route editing with drag-and-drop waypoint manipulation
 */

import L from 'leaflet';
import 'leaflet-editable';

export class RouteEditor {
    constructor(map, onRouteUpdate) {
        this.map = map;
        this.onRouteUpdate = onRouteUpdate; // Callback when route is edited
        this.editableRoute = null;
        this.waypoints = [];
        this.isEditing = false;
        this.waypointMarkers = [];
        
        // Enable leaflet-editable on map
        if (!this.map.editTools) {
            this.map.editTools = new L.Editable(this.map);
        }
    }
    
    /**
     * Make a route editable by converting it to draggable polyline with waypoint markers
     */
    enableEditing(routeLayer, routeData) {
        if (this.isEditing) {
            this.disableEditing();
        }
        
        this.isEditing = true;
        
        // Extract coordinates from route geometry
        const coords = this.extractCoordinates(routeData.geometry);
        
        // Store original route data
        this.originalRouteData = routeData;
        this.originalRouteLayer = routeLayer;
        
        // Hide original route
        if (routeLayer) {
            this.map.removeLayer(routeLayer);
        }
        
        // Create editable polyline
        this.editableRoute = L.polyline(coords, {
            color: routeData.color || '#3498db',
            weight: 5,
            opacity: 0.8,
            className: 'editable-route'
        }).addTo(this.map);
        
        // Enable editing
        this.editableRoute.enableEdit(this.map);
        
        // Create draggable waypoint markers at key points
        this.createWaypointMarkers(coords);
        
        // Listen for edits
        this.attachEditListeners();
        
        console.log('Route editing enabled');
    }
    
    /**
     * Disable editing and restore original route
     * @param {boolean} skipRestore - If true, don't restore the original route (used when saving edits)
     */
    disableEditing(skipRestore = false) {
        if (!this.isEditing) return;
        
        // Remove editable route
        if (this.editableRoute) {
            this.editableRoute.disableEdit();
            this.map.removeLayer(this.editableRoute);
            this.editableRoute = null;
        }
        
        // Remove waypoint markers
        this.clearWaypointMarkers();
        
        // Restore original route (unless we're saving edits)
        if (!skipRestore && this.originalRouteLayer) {
            this.originalRouteLayer.addTo(this.map);
        }
        
        this.isEditing = false;
        console.log('Route editing disabled');
    }
    
    /**
     * Extract lat/lng coordinates from GeoJSON geometry
     */
    extractCoordinates(geometry) {
        const coords = [];
        
        if (geometry.type === 'LineString') {
            // GeoJSON uses [lon, lat], Leaflet uses [lat, lon]
            geometry.coordinates.forEach(coord => {
                coords.push([coord[1], coord[0]]);
            });
        } else if (geometry.type === 'MultiLineString') {
            geometry.coordinates.forEach(line => {
                line.forEach(coord => {
                    coords.push([coord[1], coord[0]]);
                });
            });
        }
        
        return coords;
    }
    
    /**
     * Create draggable waypoint markers along the route
     */
    createWaypointMarkers(coords) {
        this.clearWaypointMarkers();
        
        // Sample waypoints (not every point, too many markers)
        const sampleRate = Math.max(1, Math.floor(coords.length / 10)); // Max 10 waypoints
        
        coords.forEach((coord, index) => {
            if (index === 0 || index === coords.length - 1 || index % sampleRate === 0) {
                const marker = this.createDraggableMarker(coord, index);
                this.waypointMarkers.push(marker);
            }
        });
    }
    
    /**
     * Create a single draggable waypoint marker
     */
    createDraggableMarker(latlng, index) {
        const isStart = index === 0;
        const isEnd = index === this.editableRoute.getLatLngs().length - 1;
        
        let markerColor = '#3498db'; // Blue for intermediate
        let label = 'WP';
        
        if (isStart) {
            markerColor = '#27ae60'; // Green for start
            label = 'S';
        } else if (isEnd) {
            markerColor = '#e74c3c'; // Red for end
            label = 'E';
        }
        
        const marker = L.marker(latlng, {
            draggable: true,
            icon: L.divIcon({
                className: 'waypoint-marker-editable',
                html: `<div style="background: ${markerColor}; color: white; width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: bold; border: 3px solid white; box-shadow: 0 2px 5px rgba(0,0,0,0.3);">${label}</div>`,
                iconSize: [32, 32],
                iconAnchor: [16, 16]
            }),
            routeIndex: index
        }).addTo(this.map);
        
        // Handle marker drag
        marker.on('drag', (e) => {
            this.updateRoutePoint(index, e.latlng);
        });
        
        marker.on('dragend', (e) => {
            this.onWaypointMoved(index, e.latlng);
        });
        
        // Right-click to remove (except start/end)
        if (!isStart && !isEnd) {
            marker.on('contextmenu', (e) => {
                L.DomEvent.preventDefault(e);
                this.removeWaypoint(index, marker);
            });
        }
        
        return marker;
    }
    
    /**
     * Update route polyline when waypoint is dragged
     */
    updateRoutePoint(index, latlng) {
        const latlngs = this.editableRoute.getLatLngs();
        
        // Find nearest point in polyline to update
        // For simplicity, update the closest vertex
        if (index < latlngs.length) {
            latlngs[index] = latlng;
            this.editableRoute.setLatLngs(latlngs);
        }
    }
    
    /**
     * Called when waypoint drag is complete - trigger route recalculation
     */
    onWaypointMoved(index, newLatLng) {
        console.log(`Waypoint ${index} moved to`, newLatLng);
        
        // Notify parent component to recalculate route with new waypoint
        if (this.onRouteUpdate) {
            const waypoints = this.getEditedWaypoints();
            this.onRouteUpdate({
                type: 'waypoint_moved',
                waypoints: waypoints,
                index: index,
                newPosition: newLatLng
            });
        }
    }
    
    /**
     * Remove a waypoint marker and update route
     */
    removeWaypoint(index, marker) {
        // Remove marker from map
        this.map.removeLayer(marker);
        
        // Remove from array
        const markerIndex = this.waypointMarkers.indexOf(marker);
        if (markerIndex > -1) {
            this.waypointMarkers.splice(markerIndex, 1);
        }
        
        // Update route without this waypoint
        if (this.onRouteUpdate) {
            const waypoints = this.getEditedWaypoints();
            this.onRouteUpdate({
                type: 'waypoint_removed',
                waypoints: waypoints,
                index: index
            });
        }
    }
    
    /**
     * Add a new waypoint at clicked location
     */
    addWaypoint(latlng) {
        // Find insertion point (closest segment on route)
        const closestPoint = this.findClosestSegment(latlng);
        
        // Insert new waypoint
        const latlngs = this.editableRoute.getLatLngs();
        latlngs.splice(closestPoint.index + 1, 0, latlng);
        this.editableRoute.setLatLngs(latlngs);
        
        // Create marker
        const marker = this.createDraggableMarker(latlng, closestPoint.index + 1);
        this.waypointMarkers.push(marker);
        
        // Notify update
        if (this.onRouteUpdate) {
            const waypoints = this.getEditedWaypoints();
            this.onRouteUpdate({
                type: 'waypoint_added',
                waypoints: waypoints,
                newWaypoint: latlng
            });
        }
    }
    
    /**
     * Find closest segment on route to a given point
     */
    findClosestSegment(latlng) {
        const latlngs = this.editableRoute.getLatLngs();
        let minDist = Infinity;
        let closestIndex = 0;
        
        for (let i = 0; i < latlngs.length - 1; i++) {
            const dist = this.distanceToSegment(latlng, latlngs[i], latlngs[i + 1]);
            if (dist < minDist) {
                minDist = dist;
                closestIndex = i;
            }
        }
        
        return { index: closestIndex, distance: minDist };
    }
    
    /**
     * Calculate distance from point to line segment
     */
    distanceToSegment(point, segStart, segEnd) {
        const x = point.lat;
        const y = point.lng;
        const x1 = segStart.lat;
        const y1 = segStart.lng;
        const x2 = segEnd.lat;
        const y2 = segEnd.lng;
        
        const A = x - x1;
        const B = y - y1;
        const C = x2 - x1;
        const D = y2 - y1;
        
        const dot = A * C + B * D;
        const lenSq = C * C + D * D;
        let param = -1;
        
        if (lenSq !== 0) {
            param = dot / lenSq;
        }
        
        let xx, yy;
        
        if (param < 0) {
            xx = x1;
            yy = y1;
        } else if (param > 1) {
            xx = x2;
            yy = y2;
        } else {
            xx = x1 + param * C;
            yy = y1 + param * D;
        }
        
        const dx = x - xx;
        const dy = y - yy;
        
        return Math.sqrt(dx * dx + dy * dy);
    }
    
    /**
     * Get current waypoints from edited route
     */
    getEditedWaypoints() {
        if (!this.editableRoute) return [];
        
        const latlngs = this.editableRoute.getLatLngs();
        return latlngs.map(ll => ({
            lat: ll.lat,
            lon: ll.lng
        }));
    }
    
    /**
     * Clear all waypoint markers
     */
    clearWaypointMarkers() {
        this.waypointMarkers.forEach(marker => {
            this.map.removeLayer(marker);
        });
        this.waypointMarkers = [];
    }
    
    /**
     * Attach event listeners for route editing
     */
    attachEditListeners() {
        // Double-click on route to add waypoint
        this.editableRoute.on('dblclick', (e) => {
            L.DomEvent.stop(e);
            this.addWaypoint(e.latlng);
        });
        
        // Update on vertex drag
        this.editableRoute.on('editable:vertex:dragend', (e) => {
            console.log('Vertex dragged');
            if (this.onRouteUpdate) {
                const waypoints = this.getEditedWaypoints();
                this.onRouteUpdate({
                    type: 'route_modified',
                    waypoints: waypoints
                });
            }
        });
    }
    
    /**
     * Get current edited route as GeoJSON
     */
    getEditedRouteGeoJSON() {
        if (!this.editableRoute) return null;
        
        const latlngs = this.editableRoute.getLatLngs();
        
        // Try to preserve elevation data from original route
        let coordinates;
        if (this.originalRouteData && this.originalRouteData.geometry && 
            this.originalRouteData.geometry.coordinates) {
            const originalCoords = this.originalRouteData.geometry.coordinates;
            
            // Map edited points back, preserving elevation where possible
            coordinates = latlngs.map((ll, idx) => {
                // If index exists in original and coordinates match (or close), preserve elevation
                if (idx < originalCoords.length) {
                    const origCoord = originalCoords[idx];
                    const elevation = origCoord[2] !== undefined ? origCoord[2] : 0;
                    return [ll.lng, ll.lat, elevation];
                }
                return [ll.lng, ll.lat, 0]; // New points have 0 elevation
            });
        } else {
            // No original elevation data, just use 2D coordinates
            coordinates = latlngs.map(ll => [ll.lng, ll.lat]);
        }
        
        return {
            type: 'LineString',
            coordinates: coordinates
        };
    }
    
    /**
     * Export edited route for saving
     */
    exportEditedRoute() {
        return {
            geometry: this.getEditedRouteGeoJSON(),
            waypoints: this.getEditedWaypoints(),
            isEdited: true,
            originalRoute: this.originalRouteData
        };
    }
}

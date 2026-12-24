/**
 * Start point rules for AI route requests (pure functions, no DOM).
 *
 * Order: the Start Point field, then the selected location, else nothing.
 * The End Point, waypoints and the last map click are never a start.
 */

function toNumber(value) {
    if (value === null || value === undefined || value === '') return NaN;
    return Number(value);
}

export function resolveAIStart(startField, selectedLocation) {
    const lat = toNumber(startField && startField.lat);
    const lon = toNumber(startField && startField.lon);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
        return { lat, lon, name: 'Start point', source: 'start-field' };
    }

    const selLat = toNumber(selectedLocation && selectedLocation.lat);
    const selLon = toNumber(selectedLocation && (selectedLocation.lon ?? selectedLocation.lng));
    if (Number.isFinite(selLat) && Number.isFinite(selLon)) {
        return {
            lat: selLat,
            lon: selLon,
            name: (selectedLocation && selectedLocation.name) || 'Selected location',
            source: 'selected-location'
        };
    }
    return null;
}

export const NO_START_MESSAGE =
    'Pick a start point first: use "Pick on Map" for Start Point, or click a location on the map.';

/** True while the planner is waiting for a map click to fill a field. */
export function isPickingRoutePoint(map) {
    return Boolean(map && map._routePicking);
}

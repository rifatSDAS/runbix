jest.mock('leaflet', () => ({}), { virtual: true });
jest.mock('leaflet-routing-machine', () => ({}), { virtual: true });
jest.mock('leaflet-routing-machine/dist/leaflet-routing-machine.css', () => ({}), { virtual: true });
jest.mock('polyline', () => ({}), { virtual: true });
jest.mock('../../src/components/routing/RouteEditor', () => ({ RouteEditor: class {} }));
jest.mock('../../src/components/routing/RouteExporter', () => ({ RouteExporter: class {} }));

import { RoutePlanner } from '../../src/components/routing/RoutePlanner';
import { ElevationProfile } from '../../src/components/routing/ElevationProfile';

function el() {
  const classes = new Set();
  return { style: {}, innerHTML: '', textContent: '', value: '',
    classList: { add: c => classes.add(c), remove: c => classes.delete(c), has: c => classes.has(c) } };
}

function setup() {
  const els = {};
  ['show-elevation', 'elevation-profile-container', 'ai-route-response', 'start-point', 'start-lat',
    'start-lon', 'end-point', 'end-lat', 'end-lon', 'waypoints-list', 'route-summary-section',
    'elevation-section', 'export-section', 'clear-section', 'elevation-stats-inline']
    .forEach(id => { els[id] = el(); });
  global.document = { getElementById: id => els[id] || null };
  const map = { removeLayer: jest.fn() };
  const planner = Object.create(RoutePlanner.prototype);
  Object.assign(planner, {
    map, markers: [], routeLayer: null, currentRoute: null, elevationOpen: false,
    routeEditor: { isEditing: false },
    elevationProfile: new ElevationProfile(map),
  });
  planner.elevationProfile.showProfileInline = jest.fn((c, r) => {
    c.innerHTML = `chart for ${r.id}`;
    els['elevation-stats-inline'].innerHTML = 'gain/loss/range';
  });
  return { els, planner, map };
}

afterEach(() => { delete global.document; });

test('Clear Route removes chart, stats, marker and resets the button', () => {
  const { els, planner, map } = setup();
  planner.currentRoute = { id: 'A' };
  planner.toggleElevation();
  expect(els['elevation-profile-container'].innerHTML).toBe('chart for A');
  expect(els['show-elevation'].textContent).toBe('📊 Hide Elevation Profile');
  const marker = {};
  planner.elevationProfile.marker = marker;

  planner.clearRoute();

  expect(els['elevation-profile-container'].innerHTML).toBe('');
  expect(els['elevation-profile-container'].style.display).toBe('none');
  expect(map.removeLayer).toHaveBeenCalledWith(marker);
  expect(planner.elevationProfile.marker).toBeNull();
  expect(els['show-elevation'].textContent).toBe('📊 Show Elevation Profile');
  expect(els['show-elevation'].classList.has('active')).toBe(false);
  expect(planner.elevationOpen).toBe(false);
});

test('clearing also removes the old AI result message', () => {
  const { els, planner } = setup();
  els['ai-route-response'].innerHTML = 'old';
  els['ai-route-response'].style.display = 'block';
  planner.clearRoute();
  expect(els['ai-route-response'].innerHTML).toBe('');
  expect(els['ai-route-response'].style.display).toBe('none');
});

test('open profile follows a new route (displayRoute); closed stays closed', () => {
  const { els, planner } = setup();
  planner.displayRouteInfo = jest.fn();
  planner.currentRoute = { id: 'A' };
  planner.toggleElevation();

  // simulate displayRoute's tail with a new route
  planner.currentRoute = { id: 'B' };
  planner.displayRouteInfo({});
  planner.refreshElevation();
  expect(els['elevation-profile-container'].innerHTML).toBe('chart for B');

  planner.toggleElevation(); // close
  planner.currentRoute = { id: 'C' };
  planner.refreshElevation();
  expect(els['elevation-profile-container'].innerHTML).toBe('');
  expect(planner.elevationProfile.showProfileInline).toHaveBeenCalledTimes(2);
});

test('loading a saved route keeps an open profile open and updates it', () => {
  const { els, planner } = setup();
  planner.savedRoutes = [{ id: 7, name: 'S', geometry: {} }];
  planner.displayRoute = function (r) { this.currentRoute = r; this.refreshElevation(); };
  global.alert = jest.fn();
  planner.currentRoute = { id: 'A' };
  planner.toggleElevation();
  planner.loadRoute(7);
  expect(els['elevation-profile-container'].innerHTML).toBe('chart for 7');
  expect(planner.elevationOpen).toBe(true);
});

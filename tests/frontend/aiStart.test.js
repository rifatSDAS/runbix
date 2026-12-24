import { resolveAIStart, isPickingRoutePoint } from '../../src/components/routing/aiStart';

const A = { lat: 40.0, lon: -74.0 };
const B = { lat: 41.5, lon: -73.2 };

describe('AI route start point', () => {
  test('manual route A to B, then AI request, starts at A', () => {
    // Manual route: Start field = A, End field = B (the End is never passed in).
    // The last map click (B) must not become the selected location while picking.
    const map = { _routePicking: true };
    expect(isPickingRoutePoint(map)).toBe(true); // index.js skips updateLocationInfo
    const selected = { ...A, name: 'A' };        // selected location unchanged by the pick

    const start = resolveAIStart({ lat: String(A.lat), lon: String(A.lon) }, selected);
    expect(start).toMatchObject({ lat: A.lat, lon: A.lon, source: 'start-field' });
  });

  test('Start field wins even if the selected location is the last click (B)', () => {
    const start = resolveAIStart({ lat: '40', lon: '-74' }, { ...B, name: 'B' });
    expect(start.lat).toBe(40);
    expect(start.lon).toBe(-74);
  });

  test('empty Start field falls back to the selected location', () => {
    const start = resolveAIStart({ lat: '', lon: '' }, { ...B, name: 'Selected' });
    expect(start).toMatchObject({ lat: B.lat, lon: B.lon, source: 'selected-location' });
  });

  test('selected location may use lng', () => {
    expect(resolveAIStart({}, { lat: 1, lng: 2 })).toMatchObject({ lat: 1, lon: 2 });
  });

  test('no start and no selection returns null', () => {
    expect(resolveAIStart({ lat: '', lon: '' }, null)).toBeNull();
    expect(resolveAIStart(undefined, undefined)).toBeNull();
  });

  test('not picking by default', () => {
    expect(isPickingRoutePoint({})).toBe(false);
  });
});

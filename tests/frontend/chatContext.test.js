import { buildChatContext, summarizeRoute, hideSelectLocationHint } from '../../src/utils/chatContext';

describe('assistant context', () => {
  test('sends timezone, sunrise, sunset, 3-hourly forecast and the route', () => {
    const hourly = [{ date: '2026-12-24T12:00:00', running: { rating: 'Good' } }];
    const ctx = buildChatContext({
      weatherMeta: { timezone: 3600, sunrise: 100, sunset: 200 },
      hourly,
      route: { geometry: {}, distance_km: 10, duration_minutes: 60, elevation_gain_m: 50, extra: 'x' }
    });
    expect(ctx).toMatchObject({ timezone: 3600, sunrise: 100, sunset: 200, hourly });
    expect(ctx.route).toMatchObject({ distance_km: 10, elevation_gain_m: 50 });
    expect(ctx.route.extra).toBeUndefined();
  });

  test('no route and no data give empty values', () => {
    expect(summarizeRoute(null)).toBeNull();
    expect(buildChatContext()).toEqual({ timezone: null, sunrise: null, sunset: null, hourly: [], route: null });
  });

  test('"Select a location..." is removed once a location is selected', () => {
    const removed = [];
    const mk = (cls) => ({ cls, remove() { removed.push(cls); } });
    const container = {
      querySelectorAll: (sel) => (sel === '.system-message' ? [mk('system-message')] : [])
    };
    hideSelectLocationHint(container);
    expect(removed).toEqual(['system-message']);
    expect(() => hideSelectLocationHint(null)).not.toThrow();
  });
});

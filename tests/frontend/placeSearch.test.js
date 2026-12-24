import { createRateLimiter, searchPlaces, NOMINATIM_URL, ATTRIBUTION_HTML } from '../../src/components/map/placeSearchCore';

describe('place search', () => {
  test('requests are spaced at least one second apart', async () => {
    let clock = 0;
    const sleeps = [];
    const limiter = createRateLimiter(1000, () => clock, async (ms) => { sleeps.push(ms); clock += ms; });
    const starts = [];
    await Promise.all([1, 2, 3].map(() => limiter(async () => { starts.push(clock); })));
    expect(starts).toEqual([0, 1000, 2000]);
  });

  test('searchPlaces sends one request per call to Nominatim with the encoded query', async () => {
    const fetchFn = jest.fn().mockResolvedValue({ ok: true, json: async () => [{ lat: '1', lon: '2' }] });
    const limiter = createRateLimiter(0);
    const out = await searchPlaces('São Paulo & co', limiter, fetchFn);
    expect(out).toHaveLength(1);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn.mock.calls[0][0]).toBe(`${NOMINATIM_URL}?format=json&limit=5&q=${encodeURIComponent('São Paulo & co')}`);
  });

  test('HTTP errors reject', async () => {
    const fetchFn = jest.fn().mockResolvedValue({ ok: false, status: 429 });
    await expect(searchPlaces('x', createRateLimiter(0), fetchFn)).rejects.toThrow('429');
  });

  test('attribution names Nominatim and OpenStreetMap', () => {
    expect(ATTRIBUTION_HTML).toMatch(/Nominatim/);
    expect(ATTRIBUTION_HTML).toMatch(/OpenStreetMap/);
  });
});

import { createToggleState, createSelectionMarker } from '../../src/components/map/placeSearchCore';

describe('collapsible search box', () => {
  test('starts closed; toggle opens and a second toggle closes', () => {
    const changes = [];
    const s = createToggleState((o) => changes.push(o));
    expect(s.isOpen()).toBe(false);
    s.toggle();
    expect(s.isOpen()).toBe(true);
    s.toggle();
    expect(s.isOpen()).toBe(false);
    expect(changes).toEqual([true, false]);
  });

  test('close() reports whether it closed something, so a closing map click selects nothing', () => {
    const s = createToggleState();
    expect(s.close()).toBe(false); // box already closed: the click may select a location
    s.open();
    expect(s.close()).toBe(true); // this click only closed the box
    expect(s.close()).toBe(false);
  });
});

describe('search result blue dot', () => {
  const make = () => {
    const created = [];
    const marker = createSelectionMarker((latlng, name) => {
      const m = { latlng, name, removed: false, remove() { this.removed = true; } };
      created.push(m);
      return m;
    });
    return { marker, created };
  };

  test('a new search moves the dot: only one is ever shown', () => {
    const { marker, created } = make();
    marker.show([1, 2], 'A');
    marker.show([3, 4], 'B');
    expect(created.filter((m) => !m.removed)).toHaveLength(1);
    expect(created[1].name).toBe('B');
  });

  test('clear removes the dot and reports whether there was one', () => {
    const { marker, created } = make();
    expect(marker.clear()).toBe(false);
    marker.show([1, 2], 'A');
    expect(marker.clear()).toBe(true);
    expect(created[0].removed).toBe(true);
    expect(marker.has()).toBe(false);
  });
});

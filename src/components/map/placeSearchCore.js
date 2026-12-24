// Pure logic for place search (no Leaflet, so it can be unit tested).
export const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
export const MIN_INTERVAL_MS = 1000;
export const ATTRIBUTION_HTML =
  'Search by <a href="https://nominatim.org/" target="_blank" rel="noopener noreferrer">Nominatim</a>, ' +
  'data &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';

// Returns an async function that runs `fn` but never starts two runs less than
// `minInterval` ms apart. Calls wait their turn in order.
export function createRateLimiter(minInterval = MIN_INTERVAL_MS, now = () => Date.now(),
                                  sleep = (ms) => new Promise((r) => setTimeout(r, ms))) {
  let last = -Infinity;
  let chain = Promise.resolve();
  return function limited(fn) {
    const run = chain.then(async () => {
      const wait = last + minInterval - now();
      if (wait > 0) await sleep(wait);
      last = now();
      return fn();
    });
    chain = run.catch(() => {});
    return run;
  };
}

export async function searchPlaces(query, limiter, fetchFn = fetch) {
  const url = `${NOMINATIM_URL}?format=json&limit=5&q=${encodeURIComponent(query)}`;
  const response = await limiter(() => fetchFn(url, { headers: { Accept: 'application/json' } }));
  if (!response.ok) throw new Error(`Search failed (${response.status})`);
  return response.json();
}


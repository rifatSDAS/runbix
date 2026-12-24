/**
 * Context sent with every assistant message: what the page is showing right now.
 * The backend turns timezone/sunrise/sunset into the location's local time.
 */
export function summarizeRoute(route) {
  if (!route || !route.geometry) return null;
  return {
    name: route.name || null,
    activity_type: route.activity_type || route.profile || null,
    distance_km: route.distance_km ?? null,
    duration_minutes: route.duration_minutes ?? null,
    elevation_gain_m: route.elevation_gain_m ?? null,
    elevation_loss_m: route.elevation_loss_m ?? null
  };
}

export function buildChatContext({ weatherMeta, hourly, route } = {}) {
  const meta = weatherMeta || {};
  return {
    timezone: meta.timezone ?? null,
    sunrise: meta.sunrise ?? null,
    sunset: meta.sunset ?? null,
    hourly: Array.isArray(hourly) ? hourly : [],
    route: summarizeRoute(route)
  };
}

/** Remove the "Select a location..." hint once a location is selected. */
export function hideSelectLocationHint(chatMessages) {
  if (!chatMessages) return;
  chatMessages.querySelectorAll('.system-message').forEach(el => el.remove());
}

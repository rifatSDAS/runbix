// Local weather icons (Font Awesome Free SVGs, CC BY 4.0, copied to public/assets/weather).
// Maps OpenWeather icon codes such as "10d" to a file served by this app, so the
// browser never contacts openweathermap.org for images.
const BY_CODE = {
  '01d': 'sun', '01n': 'moon',
  '02d': 'cloud-sun', '02n': 'cloud-moon',
  '03': 'cloud', '04': 'cloud',
  '09': 'cloud-showers-heavy',
  '10d': 'cloud-sun-rain', '10n': 'cloud-moon-rain',
  '11': 'cloud-bolt',
  '13': 'snowflake',
  '50': 'smog',
};

export function weatherIconUrl(code) {
  const c = String(code || '');
  const name = BY_CODE[c] || BY_CODE[c.slice(0, 2)] || 'cloud';
  return `assets/weather/${name}.svg`;
}

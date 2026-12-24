import { weatherIconUrl } from '../../src/utils/weatherIcons';

test('icon codes map to local files', () => {
  expect(weatherIconUrl('01d')).toBe('assets/weather/sun.svg');
  expect(weatherIconUrl('01n')).toBe('assets/weather/moon.svg');
  expect(weatherIconUrl('10n')).toBe('assets/weather/cloud-moon-rain.svg');
  expect(weatherIconUrl('04d')).toBe('assets/weather/cloud.svg');
  expect(weatherIconUrl('50n')).toBe('assets/weather/smog.svg');
  expect(weatherIconUrl(undefined)).toBe('assets/weather/cloud.svg');
});

test('no icon URL points at another host', () => {
  ['01d','02n','03d','09d','10d','11d','13n','50d','zz'].forEach(c => expect(weatherIconUrl(c)).not.toMatch(/^https?:/));
});

import config from '../../../../ngsw-config.json';

/**
 * Guards for the service worker settings: it may keep the app's own files, never API answers
 * (they hold private bookings, guests and payments), and never large videos.
 */
describe('service worker config', () => {
  const files = config.assetGroups.flatMap((g) => g.resources.files);

  it('keeps no API data at all', () => {
    expect('dataGroups' in config).toBe(false);
    expect(files.some((f) => f.includes('api'))).toBe(false);
  });

  it('leaves server paths to the server instead of answering them with the app', () => {
    for (const path of ['!/api/**', '!/swagger-ui/**', '!/v3/**', '!/actuator/**']) {
      expect(config.navigationUrls).toContain(path);
    }
  });

  it('stores what the app needs to start offline: the page, its code and both languages', () => {
    const app = config.assetGroups.find((g) => g.name === 'app')!;
    expect(app.installMode).toBe('prefetch');
    expect(app.resources.files).toEqual(
      expect.arrayContaining(['/index.html', '/*.js', '/*.css', '/i18n/*.json', '/manifest.webmanifest']),
    );
  });

  it('does not store the background videos', () => {
    expect(files.some((f) => /videos|\bmp4\b|\bwebm\b/.test(f))).toBe(false);
  });
});

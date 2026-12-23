import { cityCentre, sameCity } from './city-centres';

describe('cityCentre', () => {
  it('finds a city whatever the case or spacing', () => {
    const pune = cityCentre('Pune');
    expect(pune).not.toBeNull();
    expect(cityCentre('  pune ')).toEqual(pune);
    expect(cityCentre('NAVI   MUMBAI')).toEqual(cityCentre('Navi Mumbai'));
  });

  it('knows old and other names', () => {
    expect(cityCentre('Bangalore')).toEqual(cityCentre('Bengaluru'));
    expect(cityCentre('Gurgaon')).toEqual(cityCentre('Gurugram'));
    expect(cityCentre('New Delhi')).toEqual(cityCentre('Delhi'));
  });

  it('places cities in India', () => {
    for (const name of ['Delhi', 'Mumbai', 'Kolkata', 'Chennai', 'Jaipur', 'Kochi']) {
      const at = cityCentre(name)!;
      expect(at.lat).toBeGreaterThan(6);
      expect(at.lat).toBeLessThan(37);
      expect(at.lng).toBeGreaterThan(68);
      expect(at.lng).toBeLessThan(98);
    }
  });

  it('returns null for unknown or empty names, including object built-ins', () => {
    for (const name of ['Atlantis', '', '   ', null, undefined, 'constructor', 'toString', '__proto__']) {
      expect(cityCentre(name)).toBeNull();
    }
  });
});

describe('sameCity', () => {
  it('matches names that mean the same place', () => {
    expect(sameCity('Bangalore', ' bengaluru ')).toBe(true);
    expect(sameCity('Bombay', 'Mumbai')).toBe(true);
    expect(sameCity('Pune', 'PUNE')).toBe(true);
  });

  it('keeps different places apart, even ones the map does not know', () => {
    expect(sameCity('Pune', 'Mumbai')).toBe(false);
    expect(sameCity('Navi Mumbai', 'Mumbai')).toBe(false);
    expect(sameCity('Shillong', 'shillong')).toBe(true);
    expect(sameCity('constructor', 'Delhi')).toBe(false);
  });
});

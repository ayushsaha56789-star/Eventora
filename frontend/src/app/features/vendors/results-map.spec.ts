import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { fakeLeaflet, LeafletCalls } from '../../../testing/fake-leaflet';
import { testCategory } from '../../../testing/fixtures';
import { provideTestUi } from '../../../testing/test-providers';
import { VendorMapPin } from '../../core/api/api.models';
import { AREA_LOCATION_RADIUS_M, CITY_AREA_RADIUS_M } from '../../core/geo/city-centres';
import { LEAFLET_LOADER, MAP_CONSENT_KEY } from '../../core/geo/map-config';
import { cityGroups, MAX_MAP_BOXES, mapBoxes, ResultsMap } from './results-map';

/** Vendors v0, v1, … based in the given cities. */
const cities = (...names: string[]) => names.map((city, i) => ({ city, slug: `v${i}` }));

function pin(slug: string, precision: 'EXACT' | 'AREA', latitude = 18.53, longitude = 73.85): VendorMapPin {
  return {
    slug,
    businessName: `Vendor ${slug}`,
    primaryCategory: testCategory('djs'),
    city: 'Pune',
    location: { latitude, longitude, precision },
    demo: false,
  };
}

describe('mapBoxes', () => {
  it('asks around each city, sharing an area between nearby cities', () => {
    // Pune and Mumbai are close; Delhi is far; Shillong isn't on the map.
    expect(mapBoxes(cities('Pune', 'Pune', 'Mumbai', 'Delhi', 'Shillong'))).toEqual([
      { west: 72.38, south: 18.02, east: 74.36, north: 19.58 },
      { west: 76.71, south: 28.11, east: 77.71, north: 29.11 },
    ]);
  });

  it('keeps every area under the server limit of 5 degrees', () => {
    // Pune to Hyderabad is about 4.6 degrees of longitude: with the padding, too wide for one area.
    const boxes = mapBoxes(cities('Pune', 'Hyderabad', 'Ahmedabad', 'Bangalore', 'Kolkata', 'Jaipur', 'Lucknow'));
    for (const b of boxes) {
      expect(b.east - b.west).toBeLessThanOrEqual(4.9);
      expect(b.north - b.south).toBeLessThanOrEqual(4.9);
      expect(b.west).toBeLessThan(b.east);
      expect(b.south).toBeLessThan(b.north);
    }
    expect(boxes.length).toBeGreaterThan(1);
  });

  it('asks for a few areas at most, and none without known cities', () => {
    const far = cities('Delhi', 'Mumbai', 'Kolkata', 'Chennai', 'Guwahati', 'Srinagar', 'Kochi', 'Ahmedabad');
    expect(mapBoxes(far).length).toBe(MAX_MAP_BOXES);
    expect(mapBoxes(cities('Shillong', ' '))).toEqual([]);
    expect(mapBoxes([])).toEqual([]);
  });
});

describe('cityGroups', () => {
  it('counts vendors per base city, biggest first, then by name', () => {
    const groups = cityGroups(cities('Pune', 'Delhi', 'Bangalore', 'pune', 'Bengaluru', 'Shillong', 'Agra', ' '));
    expect(groups.map((g) => [g.city, g.count, g.centre !== null])).toEqual([
      ['Bangalore', 2, true],
      ['Pune', 2, true],
      ['Agra', 1, true],
      ['Delhi', 1, true],
      ['Shillong', 1, false],
    ]);
  });
});

describe('ResultsMap', () => {
  let calls: LeafletCalls;

  async function render(names: string[], city?: string, pins: VendorMapPin[] = []) {
    const fake = fakeLeaflet();
    calls = fake.calls;
    TestBed.configureTestingModule({
      providers: [provideTestUi(), { provide: LEAFLET_LOADER, useValue: () => Promise.resolve(fake.L) }],
    });
    TestBed.inject(TranslateService).use('en');
    const fixture = TestBed.createComponent(ResultsMap);
    fixture.componentRef.setInput('vendors', cities(...names));
    fixture.componentRef.setInput('city', city);
    fixture.componentRef.setInput('pins', pins);
    const chosen: (string | null)[] = [];
    const opened: string[] = [];
    fixture.componentInstance.citySelect.subscribe((c) => chosen.push(c));
    fixture.componentInstance.vendorSelect.subscribe((slug) => opened.push(slug));
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement, chosen, opened };
  }

  const chips = (el: HTMLElement) => Array.from(el.querySelectorAll<HTMLButtonElement>('button[aria-pressed]'));

  beforeEach(() => localStorage.setItem(MAP_CONSENT_KEY, 'on'));
  afterEach(() => localStorage.removeItem(MAP_CONSENT_KEY));

  it('explains what it shows and lists each city with its count', async () => {
    const { el } = await render(['Pune', 'Pune', 'Shillong']);
    expect(el.textContent).toContain('The 3 vendors on this page, grouped by city.');
    expect(chips(el).map((b) => b.textContent!.replace(/\s+/g, ' ').trim())).toEqual([
      'Pune · 2 vendors',
      'Shillong · 1 vendor · Not on the map',
    ]);
  });

  it('uses the singular for one vendor', async () => {
    const { el } = await render(['Pune']);
    expect(el.textContent).toContain('The 1 vendor on this page, by city.');
  });

  it('marks each known city with a count pin that can be chosen', async () => {
    await render(['Pune', 'Pune', 'Delhi', 'Shillong']);
    expect(calls.circles.map((c) => c.options.radius)).toEqual([CITY_AREA_RADIUS_M, CITY_AREA_RADIUS_M]);
    expect(calls.markers.map((m) => m.options['title'])).toEqual([
      'Pune: 2 vendors. Show only this city.',
      'Delhi: 1 vendor. Show only this city.',
    ]);
    expect(calls.markers.every((m) => m.options['keyboard'] === true)).toBe(true);
    expect(calls.markers[0].options.icon.options.html.textContent).toContain('2');
  });

  it('filters by a city chosen in the list or on the map', async () => {
    const { el, chosen } = await render(['Pune', 'Pune', 'Delhi']);
    // Pune has more vendors, so it comes first in both the list and the pins.
    chips(el)[1].click();
    calls.markers[0].handlers['click']();
    expect(chosen).toEqual(['Delhi', 'Pune']);
  });

  it('shows the active city and clears the filter when it is chosen again', async () => {
    const { el, chosen } = await render(['Bangalore'], 'bengaluru');
    const chip = chips(el)[0];
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(calls.markers[0].options['title']).toBe('Bangalore: 1 vendor, filter on. Show all cities.');
    expect(calls.markers[0].options.icon.options.className).toContain('ev-map-pin--active');
    chip.click();
    expect(chosen).toEqual([null]);
  });

  it('pins the vendors on this page that show where they are, and opens one when chosen', async () => {
    const { el, chosen, opened } = await render(['Pune', 'Pune', 'Pune'], undefined, [
      pin('v0', 'EXACT', 18.524612, 73.8567),
      pin('v1', 'AREA', 18.52, 73.86),
      // Not on this page, and a repeat (two map areas can overlap): neither is drawn.
      pin('elsewhere', 'AREA'),
      pin('v0', 'AREA'),
    ]);
    expect(calls.circles.map((c) => c.options.radius)).toEqual([CITY_AREA_RADIUS_M, AREA_LOCATION_RADIUS_M]);
    expect([calls.circles[1].at.lat, calls.circles[1].at.lng]).toEqual([18.52, 73.86]);
    expect(calls.markers.map((m) => m.options['title'])).toEqual([
      'Pune: 3 vendors. Show only this city.',
      'Vendor v0, exact spot. Open their page.',
      'Vendor v1, rough area. Open their page.',
    ]);
    expect([calls.markers[1].at.lat, calls.markers[1].at.lng]).toEqual([18.524612, 73.8567]);
    expect(calls.markers[1].options.icon.options.html.textContent).toContain('V');
    expect(calls.markers.every((m) => m.options['keyboard'] === true)).toBe(true);
    expect(el.querySelector('[data-testid="results-map-located"]')!.textContent).toContain(
      "2 of these vendors show where they are. Pick a vendor's pin on the map to open their page.",
    );

    calls.markers[2].handlers['click']();
    calls.markers[0].handlers['click']();
    expect(opened).toEqual(['v1']);
    expect(chosen).toEqual(['Pune']);
  });

  it('says nothing about pins when no vendor on the page has one', async () => {
    const { el } = await render(['Pune'], undefined, [pin('elsewhere', 'EXACT')]);
    expect(el.querySelector('[data-testid="results-map-located"]')).toBeNull();
    expect(calls.markers.length).toBe(1);
  });
});

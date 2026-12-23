import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { provideTestUi } from '../../../testing/test-providers';
import { CITY_AREA_RADIUS_M, cityCentre } from '../../core/geo/city-centres';
import { MAP_CONSENT_KEY } from '../../core/geo/map-config';
import { VendorDetail } from '../../core/api/api.models';
import { AREA_LOCATION_RADIUS_M, VendorWhere, wherePlaces, whereRows } from './vendor-where';

const t = (key: string, params?: Record<string, unknown>) => `${key}${params ? ' ' + JSON.stringify(params) : ''}`;

describe('whereRows', () => {
  it('puts the base city first and lists each other city once', () => {
    expect(whereRows('Bangalore', ['Bengaluru', ' Mysuru ', 'mysore', 'Shillong', ''])).toEqual([
      { name: 'Bangalore', base: true, mapped: true },
      { name: 'Mysuru', base: false, mapped: true },
      { name: 'Shillong', base: false, mapped: false },
    ]);
  });
});

describe('wherePlaces', () => {
  it('draws an approximate area for each city the map knows', () => {
    const places = wherePlaces(whereRows('Delhi', ['Gurugram', 'Shillong']), null, 'Beat Bazaar', t);
    expect(places.map((p) => [p.id, p.tone, p.caption, p.radius])).toEqual([
      ['city:Delhi', 'main', 'Delhi', CITY_AREA_RADIUS_M],
      ['city:Gurugram', 'soft', 'Gurugram', CITY_AREA_RADIUS_M],
    ]);
    expect(places[0]).toMatchObject(cityCentre('Delhi')!);
    expect(places[0].label).toBe('map.where.placeBase {"city":"Delhi"}');
    expect(places[1].label).toBe('map.where.placeArea {"city":"Gurugram"}');
    expect(places.some((p) => p.selectable)).toBe(false);
  });

  it('pins an exact location with the business initial', () => {
    const places = wherePlaces(
      whereRows('Delhi', []),
      { latitude: 28.55, longitude: 77.25, precision: 'EXACT' },
      'beat Bazaar',
      t,
    );
    const pin = places.at(-1)!;
    expect(pin).toMatchObject({ id: 'location', lat: 28.55, lng: 77.25, badge: 'B', caption: 'beat Bazaar' });
    expect(pin.radius).toBeUndefined();
    expect(pin.label).toBe('map.where.placeExact {"name":"beat Bazaar"}');
    // The base city's own name tag would sit on top of the pin, so it goes.
    expect(places[0].caption).toBeUndefined();
  });

  it('draws a rough area, not a pin, for an AREA location', () => {
    const pin = wherePlaces(
      whereRows('Delhi', []),
      { latitude: 28.55, longitude: 77.25, precision: 'AREA' },
      'Beat Bazaar',
      t,
    ).at(-1)!;
    expect(pin.radius).toBe(AREA_LOCATION_RADIUS_M);
    expect(pin.badge).toBeUndefined();
    expect(pin.label).toBe('map.where.placeNear {"name":"Beat Bazaar"}');
  });

  it('ignores a location without real numbers', () => {
    const places = wherePlaces(
      whereRows('Delhi', []),
      { latitude: Number.NaN, longitude: 77.25, precision: 'EXACT' },
      'Beat Bazaar',
      t,
    );
    expect(places.map((p) => p.id)).toEqual(['city:Delhi']);
  });
});

describe('VendorWhere', () => {
  type Where = Pick<VendorDetail, 'businessName' | 'city' | 'serviceAreas' | 'location'>;

  async function render(vendor: Where) {
    TestBed.configureTestingModule({ providers: [provideTestUi()] });
    TestBed.inject(TranslateService).use('en');
    const fixture = TestBed.createComponent(VendorWhere);
    fixture.componentRef.setInput('vendor', vendor);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => localStorage.removeItem(MAP_CONSENT_KEY));

  it('lists where the vendor works and offers the map without loading it', async () => {
    const el = await render({ businessName: 'Beat Bazaar', city: 'Delhi', serviceAreas: ['Gurugram', 'Shillong'] });
    expect(el.querySelector('section#where h2')?.textContent).toContain('Where they work');
    expect(el.textContent).toContain('Beat Bazaar is based in Delhi and also works in the places below.');
    const rows = Array.from(el.querySelectorAll('[data-testid="where-list"] li')).map((li) =>
      li.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(rows).toEqual([
      expect.stringMatching(/Delhi.*Home base.*Shown roughly/),
      expect.stringMatching(/Gurugram.*Also serves.*Shown roughly/),
      expect.stringMatching(/Shillong.*Also serves.*Not on the map/),
    ]);
    expect(el.textContent).toContain("never shows a vendor's exact address");
    expect(el.querySelector('[data-testid="map-consent"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="where-no-map"]')).toBeNull();
  });

  it('shows the shared spot in the list when the vendor has one', async () => {
    const el = await render({
      businessName: 'Beat Bazaar',
      city: 'Delhi',
      serviceAreas: [],
      location: { latitude: 28.55, longitude: 77.25, precision: 'AREA' },
    });
    expect(el.textContent).toContain('Beat Bazaar is based in Delhi.');
    expect(el.querySelector('[data-testid="where-list"]')?.textContent).toContain('Rough area, shared by the vendor');
  });

  it('keeps to the list when no city can be placed on the map', async () => {
    const el = await render({ businessName: 'Hill Beats', city: 'Shillong', serviceAreas: ['Tura'] });
    expect(el.querySelector('[data-testid="map-consent"]')).toBeNull();
    expect(el.querySelector('[data-testid="where-no-map"]')?.textContent).toContain(
      "We can't place these cities on the map yet.",
    );
  });
});

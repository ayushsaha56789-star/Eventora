import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { fakeLeaflet, LeafletCalls } from '../../../testing/fake-leaflet';
import { provideTestUi } from '../../../testing/test-providers';
import { CITY_AREA_RADIUS_M } from '../../core/geo/city-centres';
import { LEAFLET_LOADER, MAP_CONSENT_KEY } from '../../core/geo/map-config';
import { cityGroups, ResultsMap } from './results-map';

const cities = (...names: string[]) => names.map((city) => ({ city }));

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

  async function render(names: string[], city?: string) {
    const fake = fakeLeaflet();
    calls = fake.calls;
    TestBed.configureTestingModule({
      providers: [provideTestUi(), { provide: LEAFLET_LOADER, useValue: () => Promise.resolve(fake.L) }],
    });
    TestBed.inject(TranslateService).use('en');
    const fixture = TestBed.createComponent(ResultsMap);
    fixture.componentRef.setInput('vendors', cities(...names));
    fixture.componentRef.setInput('city', city);
    const chosen: (string | null)[] = [];
    fixture.componentInstance.citySelect.subscribe((c) => chosen.push(c));
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement, chosen };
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
});

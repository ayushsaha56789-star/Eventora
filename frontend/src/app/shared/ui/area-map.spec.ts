import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LeafletCalls, fakeLeaflet } from '../../../testing/fake-leaflet';
import { provideTestUi } from '../../../testing/test-providers';
import { LEAFLET_LOADER, LeafletModule, MAP_CONSENT_KEY, MAP_TILES } from '../../core/geo/map-config';
import { AppStatusService } from '../../core/pwa/app-status.service';
import { AreaMap, MapPlace } from './area-map';

describe('AreaMap', () => {
  let online: ReturnType<typeof signal<boolean>>;
  let calls: LeafletCalls;
  let loader: ReturnType<typeof vi.fn<() => Promise<LeafletModule>>>;

  const PUNE: MapPlace = {
    id: 'Pune',
    lat: 18.52,
    lng: 73.85,
    radius: 12_000,
    badge: '3',
    caption: 'Pune',
    label: 'Pune: 3 vendors. Show only this city.',
    selectable: true,
  };

  function setup(): void {
    online = signal(true);
    const fake = fakeLeaflet();
    calls = fake.calls;
    loader = vi.fn(() => Promise.resolve(fake.L));
    TestBed.configureTestingModule({
      providers: [
        provideTestUi(),
        { provide: AppStatusService, useValue: { online } },
        { provide: LEAFLET_LOADER, useValue: loader },
      ],
    });
  }

  /** Renders, lets the loader's promise settle, then renders again. */
  async function settle(fixture: ComponentFixture<AreaMap>): Promise<HTMLElement> {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  async function render(places: MapPlace[] = [PUNE]) {
    const fixture = TestBed.createComponent(AreaMap);
    fixture.componentRef.setInput('label', 'Map of vendors on this page');
    fixture.componentRef.setInput('places', places);
    const el = await settle(fixture);
    return { fixture, el };
  }

  const q = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);

  beforeEach(() => {
    localStorage.removeItem(MAP_CONSENT_KEY);
    setup();
  });

  afterEach(() => localStorage.removeItem(MAP_CONSENT_KEY));

  it('asks first and loads nothing until the visitor chooses to see the map', async () => {
    const { el } = await render();
    expect(q(el, 'map-consent')?.textContent).toContain('OpenStreetMap');
    expect(q(el, 'map-canvas')).toBeNull();
    expect(loader).not.toHaveBeenCalled();
  });

  it('loads Leaflet on "Show map", remembers the choice and draws with the configured tiles', async () => {
    const { fixture, el } = await render();
    q(el, 'map-consent')!.querySelector('button')!.click();
    await settle(fixture);

    expect(loader).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(MAP_CONSENT_KEY)).toBe('on');
    const canvas = q(el, 'map-canvas')!;
    expect(canvas.getAttribute('role')).toBe('region');
    expect(canvas.getAttribute('aria-label')).toBe('Map of vendors on this page');
    expect(canvas.getAttribute('aria-describedby')).toBe(el.querySelector('p[id^="ev-map-hint-"]')?.id);

    const tiles = TestBed.inject(MAP_TILES);
    expect(calls.maps).toHaveLength(1);
    expect(calls.maps[0].el).toBe(canvas);
    expect(calls.maps[0].options['scrollWheelZoom']).toBe(false);
    expect(calls.tiles[0].url).toBe(tiles.url);
    expect(calls.tiles[0].options['attribution']).toContain('OpenStreetMap');
    expect(el.textContent).not.toContain('Loading the map');
  });

  it('opens straight away once maps are allowed on this device', async () => {
    localStorage.setItem(MAP_CONSENT_KEY, 'on');
    const { el } = await render();
    expect(loader).toHaveBeenCalledTimes(1);
    expect(q(el, 'map-consent')).toBeNull();
    expect(calls.maps).toHaveLength(1);
  });

  it('draws areas and pins, and fits the view to them', async () => {
    localStorage.setItem(MAP_CONSENT_KEY, 'on');
    await render([PUNE, { id: 'soft', lat: 19, lng: 73, radius: 12_000, tone: 'soft', label: 'Mumbai, also served' }]);

    expect(calls.circles.map((c) => c.options.className)).toEqual(['ev-map-area', 'ev-map-area ev-map-area--soft']);
    expect(calls.circles.every((c) => c.options.interactive === false)).toBe(true);
    // A place with neither badge nor caption is an area only.
    expect(calls.markers).toHaveLength(1);
    expect(calls.maps[0].fitted?.points).toHaveLength(2);
  });

  it('shows India when there is nothing to draw', async () => {
    localStorage.setItem(MAP_CONSENT_KEY, 'on');
    await render([]);
    expect(calls.maps[0].fitted).toBeNull();
    expect(calls.maps[0].view?.[1]).toBe(4);
  });

  it('writes names as text, never as markup', async () => {
    localStorage.setItem(MAP_CONSENT_KEY, 'on');
    await render([{ ...PUNE, caption: '<img src=x onerror=alert(1)>', label: '<b>Pune</b>' }]);
    const html = calls.markers[0].options.icon.options.html;
    expect(html.querySelector('img')).toBeNull();
    expect(html.querySelector('b')).toBeNull();
    expect(html.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(html.querySelector('.sr-only')?.textContent).toBe('<b>Pune</b>');
  });

  it('hides names that would cover another pin or name, keeping the chosen one, then the first', async () => {
    localStorage.setItem(MAP_CONSENT_KEY, 'on');
    const MUMBAI: MapPlace = { ...PUNE, id: 'Mumbai', badge: '2', caption: 'Mumbai', label: 'Mumbai' };
    const NASHIK: MapPlace = { ...PUNE, id: 'Nashik', badge: '1', caption: 'Nashik', label: 'Nashik' };
    const { fixture } = await render([PUNE, MUMBAI, NASHIK]);

    const part = (marker: number, name: 'bubble' | 'caption') =>
      calls.markers[marker].options.icon.options.html.querySelector<HTMLElement>(`.ev-map-pin__${name}`)!;
    const box = (el: HTMLElement, left: number, top: number, width: number, height: number) => {
      el.getBoundingClientRect = () =>
        ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;
    };
    /** Lays out three pins from `first` on: Pune's and Mumbai's names overlap, and Nashik's runs under Pune's pin. */
    const crowd = (first: number) => {
      box(part(first, 'bubble'), 100, 100, 34, 34);
      box(part(first, 'caption'), 92, 138, 50, 20);
      box(part(first + 1, 'bubble'), 130, 60, 34, 34);
      box(part(first + 1, 'caption'), 120, 145, 50, 20);
      box(part(first + 2, 'bubble'), 60, 40, 34, 34);
      box(part(first + 2, 'caption'), 80, 110, 50, 20);
    };
    const hidden = (first: number) =>
      [0, 1, 2].map((i) => part(first + i, 'caption').classList.contains('ev-map-pin__caption--hidden'));

    // Nothing laid out yet (as in jsdom): every name shows.
    expect(hidden(0)).toEqual([false, false, false]);

    crowd(0);
    calls.maps[0].handlers['zoomend']();
    expect(hidden(0)).toEqual([false, true, true]);

    fixture.componentRef.setInput('places', [PUNE, { ...MUMBAI, active: true }, NASHIK]);
    await settle(fixture);
    crowd(3);
    calls.maps[0].handlers['zoomend']();
    expect(hidden(3)).toEqual([true, false, true]);
  });

  it('lets people choose a pin with a click or with Enter', async () => {
    localStorage.setItem(MAP_CONSENT_KEY, 'on');
    const { fixture } = await render();
    const chosen: string[] = [];
    fixture.componentInstance.placeSelect.subscribe((id) => chosen.push(id));
    const marker = calls.markers[0];
    expect(marker.options['keyboard']).toBe(true);
    expect(marker.options['title']).toBe(PUNE.label);

    marker.handlers['click']();
    const preventDefault = vi.fn();
    marker.handlers['keydown']({ originalEvent: { key: 'Enter', preventDefault } });
    marker.handlers['keydown']({ originalEvent: { key: 'a', preventDefault } });
    expect(chosen).toEqual(['Pune', 'Pune']);
    expect(preventDefault).toHaveBeenCalledTimes(1);
  });

  it('keeps pins that are just labels out of the tab order', async () => {
    localStorage.setItem(MAP_CONSENT_KEY, 'on');
    await render([{ ...PUNE, selectable: false }]);
    expect(calls.markers[0].options['keyboard']).toBe(false);
    expect(calls.markers[0].options['interactive']).toBe(false);
    expect(calls.markers[0].handlers['click']).toBeUndefined();
  });

  it('redraws when the places change', async () => {
    localStorage.setItem(MAP_CONSENT_KEY, 'on');
    const { fixture } = await render();
    fixture.componentRef.setInput('places', [{ ...PUNE, id: 'Delhi', lat: 28.6, lng: 77.2 }]);
    await settle(fixture);
    expect(calls.groups).toHaveLength(2);
    expect(calls.groups[0].removed).toBe(true);
    expect(calls.maps).toHaveLength(1);
  });

  it('says the map needs the internet while offline, and loads once back online', async () => {
    localStorage.setItem(MAP_CONSENT_KEY, 'on');
    online.set(false);
    const { fixture, el } = await render();
    expect(q(el, 'map-offline')?.textContent).toContain('The map needs the internet');
    expect(loader).not.toHaveBeenCalled();

    online.set(true);
    await settle(fixture);
    expect(q(el, 'map-offline')).toBeNull();
    expect(loader).toHaveBeenCalledTimes(1);
    expect(calls.maps).toHaveLength(1);
  });

  it('says so when Leaflet fails to load, and tries again on request', async () => {
    localStorage.setItem(MAP_CONSENT_KEY, 'on');
    const real = loader.getMockImplementation()!;
    loader.mockImplementationOnce(() => Promise.reject(new Error('chunk failed')));
    const { fixture, el } = await render();
    expect(q(el, 'map-failed')?.textContent).toContain("The map didn't load");
    expect(calls.maps).toHaveLength(0);

    loader.mockImplementation(real);
    q(el, 'map-failed')!.querySelector('button')!.click();
    await settle(fixture);
    expect(loader).toHaveBeenCalledTimes(2);
    expect(q(el, 'map-failed')).toBeNull();
    expect(calls.maps).toHaveLength(1);
  });

  it('tells people when the map pictures fail, and fetches them again', async () => {
    localStorage.setItem(MAP_CONSENT_KEY, 'on');
    const { fixture, el } = await render();
    const tiles = calls.tiles[0];
    tiles.handlers['tileerror']();
    tiles.handlers['tileerror']();
    await settle(fixture);
    expect(q(el, 'map-tiles-failed')).toBeNull();

    tiles.handlers['tileerror']();
    await settle(fixture);
    expect(q(el, 'map-tiles-failed')?.textContent).toContain("Some map pictures didn't load.");

    q(el, 'map-tiles-failed')!.querySelector('button')!.click();
    await settle(fixture);
    expect(tiles.redraws).toBe(1);
    expect(q(el, 'map-tiles-failed')).toBeNull();
  });

  it('does not complain about a few missing pictures once others have loaded', async () => {
    localStorage.setItem(MAP_CONSENT_KEY, 'on');
    const { fixture, el } = await render();
    const tiles = calls.tiles[0];
    tiles.handlers['tileload']();
    for (let i = 0; i < 5; i++) {
      tiles.handlers['tileerror']();
    }
    await settle(fixture);
    expect(q(el, 'map-tiles-failed')).toBeNull();
  });

  it('turns maps off: removes the map, forgets the choice and asks again', async () => {
    localStorage.setItem(MAP_CONSENT_KEY, 'on');
    const { fixture, el } = await render();
    q(el, 'map-turn-off')!.click();
    await settle(fixture);

    expect(calls.maps[0].removed).toBe(true);
    expect(localStorage.getItem(MAP_CONSENT_KEY)).toBeNull();
    expect(q(el, 'map-consent')).not.toBeNull();
    expect(q(el, 'map-canvas')).toBeNull();
  });

  it('removes the map when the page goes away', async () => {
    localStorage.setItem(MAP_CONSENT_KEY, 'on');
    const { fixture } = await render();
    fixture.destroy();
    expect(calls.maps[0].removed).toBe(true);
  });
});

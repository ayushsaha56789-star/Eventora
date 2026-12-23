import { LeafletModule } from '../app/core/geo/map-config';

type Handler = (event?: unknown) => void;

export interface FakeMap {
  el: HTMLElement;
  options: Record<string, unknown>;
  removed: boolean;
  fitted: FakeBounds | null;
  view: [unknown, number] | null;
  handlers: Record<string, Handler>;
}

export interface FakeTiles {
  url: string;
  options: Record<string, unknown>;
  handlers: Record<string, Handler>;
  redraws: number;
}

export interface FakeMarker {
  at: { lat: number; lng: number };
  options: { icon: { options: { className: string; html: HTMLElement; iconSize: [number, number] } } } & Record<
    string,
    unknown
  >;
  handlers: Record<string, Handler>;
}

export interface FakeCircle {
  at: { lat: number; lng: number };
  options: { radius: number; className: string; interactive: boolean };
}

export interface FakeGroup {
  items: unknown[];
  removed: boolean;
}

export class FakeBounds {
  constructor(readonly points: { lat: number; lng: number }[]) {}
  extend(other: FakeBounds): FakeBounds {
    this.points.push(...other.points);
    return this;
  }
}

/** Everything a fake Leaflet was asked to draw, for assertions. */
export interface LeafletCalls {
  maps: FakeMap[];
  tiles: FakeTiles[];
  markers: FakeMarker[];
  circles: FakeCircle[];
  groups: FakeGroup[];
}

/**
 * The few parts of Leaflet the map component uses, recording each call. jsdom has no layout, so
 * the real library can't run in unit tests.
 */
export function fakeLeaflet(): { L: LeafletModule; calls: LeafletCalls } {
  const calls: LeafletCalls = { maps: [], tiles: [], markers: [], circles: [], groups: [] };
  const L = {
    map(el: HTMLElement, options: Record<string, unknown>) {
      const map = {
        el,
        options,
        removed: false,
        fitted: null as FakeBounds | null,
        view: null as [unknown, number] | null,
        handlers: {} as Record<string, Handler>,
        getContainer: () => el,
        on(event: string, fn: Handler) {
          map.handlers[event] = fn;
          return map;
        },
        fitBounds(bounds: FakeBounds) {
          map.fitted = bounds;
          return map;
        },
        setView(centre: unknown, zoom: number) {
          map.view = [centre, zoom];
          return map;
        },
        invalidateSize: () => map,
        remove() {
          map.removed = true;
          return map;
        },
      };
      calls.maps.push(map);
      return map;
    },
    tileLayer(url: string, options: Record<string, unknown>) {
      const tiles = {
        url,
        options,
        handlers: {} as Record<string, Handler>,
        redraws: 0,
        on(event: string, fn: Handler) {
          tiles.handlers[event] = fn;
          return tiles;
        },
        addTo: () => tiles,
        redraw() {
          tiles.redraws += 1;
          return tiles;
        },
      };
      calls.tiles.push(tiles);
      return tiles;
    },
    layerGroup() {
      const group = {
        items: [] as unknown[],
        removed: false,
        addTo: () => group,
        remove() {
          group.removed = true;
          return group;
        },
      };
      calls.groups.push(group);
      return group;
    },
    latLng(lat: number, lng: number) {
      return { lat, lng, toBounds: () => new FakeBounds([{ lat, lng }]) };
    },
    circle(at: { lat: number; lng: number }, options: FakeCircle['options']) {
      const circle = {
        at,
        options,
        addTo(group: FakeGroup) {
          group.items.push(circle);
          return circle;
        },
      };
      calls.circles.push(circle);
      return circle;
    },
    divIcon: (options: unknown) => ({ options }),
    marker(at: { lat: number; lng: number }, options: FakeMarker['options']) {
      const marker = {
        at,
        options,
        handlers: {} as Record<string, Handler>,
        on(event: string, fn: Handler) {
          marker.handlers[event] = fn;
          return marker;
        },
        addTo(group: FakeGroup) {
          group.items.push(marker);
          return marker;
        },
      };
      calls.markers.push(marker);
      return marker;
    },
  };
  return { L: L as unknown as LeafletModule, calls };
}

import { DOCUMENT, Injectable, InjectionToken, inject, signal } from '@angular/core';

export type LeafletModule = typeof import('leaflet');

/** Where map pictures (tiles) come from, and the credit that must be shown with them. */
export interface MapTileConfig {
  /** Leaflet tile URL template, for example `https://tile.openstreetmap.org/{z}/{x}/{y}.png`. */
  url: string;
  /** HTML credit shown in the map corner. Required by the OpenStreetMap licence. */
  attribution: string;
  maxZoom: number;
}

/**
 * Map tiles. OpenStreetMap's own servers are fine for development and demos under their tile usage
 * policy (credit shown, no bulk or offline downloads, light traffic). A production install should
 * provide this token with its own tile server or a paid provider.
 */
export const MAP_TILES = new InjectionToken<MapTileConfig>('MAP_TILES', {
  providedIn: 'root',
  factory: () => ({
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    maxZoom: 19,
  }),
});

/** The built stylesheet for Leaflet (a separate, lazily loaded file; see angular.json). */
export const LEAFLET_CSS_HREF = 'leaflet.css';

/**
 * Loads Leaflet and its stylesheet the first time a map is shown, never before. A token so tests
 * can hand in a fake Leaflet.
 */
export const LEAFLET_LOADER = new InjectionToken<() => Promise<LeafletModule>>('LEAFLET_LOADER', {
  providedIn: 'root',
  factory: () => {
    const doc = inject(DOCUMENT);
    let pending: Promise<LeafletModule> | null = null;
    return () => {
      pending ??= Promise.all([loadStylesheet(doc, LEAFLET_CSS_HREF), import('leaflet')])
        .then(([, mod]) => ('default' in mod && mod.default ? mod.default : mod) as LeafletModule)
        .catch((err: unknown) => {
          pending = null; // let "Try again" start afresh
          throw err;
        });
      return pending;
    };
  },
});

function loadStylesheet(doc: Document, href: string): Promise<void> {
  const id = 'ev-leaflet-css';
  const existing = doc.getElementById(id) as HTMLLinkElement | null;
  if (existing?.sheet) {
    return Promise.resolve();
  }
  existing?.remove();
  return new Promise((resolve, reject) => {
    const link = doc.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = href;
    link.onload = () => resolve();
    link.onerror = () => {
      link.remove();
      reject(new Error(`Could not load ${href}`));
    };
    doc.head.appendChild(link);
  });
}

export const MAP_CONSENT_KEY = 'ev.maps';

/**
 * Whether the visitor has chosen to load maps. Maps fetch pictures from a third-party server, so
 * nothing loads until they say yes. The choice is kept on this device and shared by every map.
 */
@Injectable({ providedIn: 'root' })
export class MapConsent {
  private readonly storage = storageOf(inject(DOCUMENT));
  private readonly _granted = signal(this.read() === 'on');
  readonly granted = this._granted.asReadonly();

  grant(): void {
    this._granted.set(true);
    this.write('on');
  }

  revoke(): void {
    this._granted.set(false);
    this.write(null);
  }

  private read(): string | null {
    try {
      return this.storage?.getItem(MAP_CONSENT_KEY) ?? null;
    } catch {
      return null;
    }
  }

  private write(value: string | null): void {
    try {
      if (value === null) {
        this.storage?.removeItem(MAP_CONSENT_KEY);
      } else {
        this.storage?.setItem(MAP_CONSENT_KEY, value);
      }
    } catch {
      // Private mode or storage full: the choice lasts for this visit only.
    }
  }
}

function storageOf(doc: Document): Storage | null {
  try {
    return doc.defaultView?.localStorage ?? null;
  } catch {
    return null;
  }
}

import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  Injector,
  ViewEncapsulation,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import type * as Leaflet from 'leaflet';
import { LEAFLET_LOADER, LeafletModule, MAP_TILES, MapConsent } from '../../core/geo/map-config';
import { AppStatusService } from '../../core/pwa/app-status.service';

/** Something to mark on the map. */
export interface MapPlace {
  id: string;
  lat: number;
  lng: number;
  /** Full description for screen readers and the hover tooltip. */
  label: string;
  /** Draws an approximate area: a circle this many metres across from the centre. */
  radius?: number;
  /** Short text in a round marker, such as a count. */
  badge?: string;
  /** Name tag shown under the point, such as the city. */
  caption?: string;
  /** Markers that can be chosen with a click or Enter; the map emits `placeSelect`. */
  selectable?: boolean;
  /** `soft` draws a dashed, lighter area (for example, cities a vendor also travels to). */
  tone?: 'main' | 'soft';
  active?: boolean;
}

type Phase = 'consent' | 'offline' | 'failed' | 'loading' | 'ready';

/** A pin's name tag and round marker, kept to hide names that would cover other pins. */
interface PinLabel {
  caption: HTMLElement | null;
  bubble: HTMLElement | null;
  active: boolean;
}

/** Whether two boxes overlap. A box with no size has not been laid out, so it covers nothing. */
function overlaps(a: DOMRect, b: DOMRect): boolean {
  const empty = (r: DOMRect) => r.width === 0 && r.height === 0;
  if (empty(a) || empty(b)) {
    return false;
  }
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/** Centre of India, for a map with nothing on it. */
const INDIA: [number, number] = [22.5, 79];
let nextId = 0;

/**
 * A map of places, drawn with Leaflet over OpenStreetMap tiles.
 * - Nothing (not even Leaflet) loads until the visitor chooses "Show map"; the choice is remembered.
 * - Offline, or when Leaflet or the tiles fail, it says so. The page around it must always list the
 *   same places as text, so the map is never the only way to read them.
 */
@Component({
  selector: 'ev-area-map',
  imports: [LucideDynamicIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: { class: 'block' },
  styles: `
    .ev-map-canvas.leaflet-container {
      background: var(--color-lavender);
      font: inherit;
      font-size: 0.75rem;
    }
    .dark .ev-map-canvas .leaflet-tile-pane {
      filter: invert(1) hue-rotate(180deg) brightness(0.92) contrast(0.88);
    }
    .ev-map-area {
      stroke: var(--color-brand-600);
      stroke-width: 2;
      fill: var(--color-brand-400);
      fill-opacity: 0.2;
    }
    .ev-map-area--soft {
      stroke: var(--color-accent-600);
      stroke-dasharray: 6 6;
      fill: var(--color-accent-400);
      fill-opacity: 0.14;
    }
    .ev-map-pin {
      position: relative;
    }
    .ev-map-pin[role='button'] {
      cursor: pointer;
    }
    .ev-map-pin:focus-visible {
      outline: none;
    }
    .ev-map-pin__bubble {
      display: grid;
      place-items: center;
      width: 100%;
      height: 100%;
      border: 2px solid var(--color-edge);
      border-radius: 9999px;
      background: var(--color-surface);
      color: var(--color-ink);
      font-weight: 800;
      font-size: 0.8125rem;
      box-shadow: var(--shadow-pop-sm);
    }
    .ev-map-pin--active .ev-map-pin__bubble,
    .ev-map-pin__bubble--main {
      background: var(--color-brand-600);
      color: #fff;
    }
    .ev-map-pin:focus-visible .ev-map-pin__bubble,
    .ev-map-pin:focus-visible .ev-map-pin__caption {
      outline: 3px solid var(--color-brand-400);
      outline-offset: 2px;
    }
    .ev-map-pin__caption {
      position: absolute;
      top: calc(100% + 4px);
      left: 50%;
      transform: translateX(-50%);
      padding: 1px 8px;
      border: 1.5px solid var(--color-edge);
      border-radius: 9999px;
      background: var(--color-surface);
      color: var(--color-ink);
      font-weight: 700;
      white-space: nowrap;
    }
    .ev-map-pin--tag .ev-map-pin__caption {
      top: 50%;
      transform: translate(-50%, -50%);
    }
    .ev-map-pin__caption--hidden {
      visibility: hidden;
    }
  `,
  template: `
    @switch (phase()) {
      @case ('consent') {
        <div
          class="flex flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-brand-300 bg-brand-50/60 p-6 text-center"
          [style.min-height]="height()"
          data-testid="map-consent"
        >
          <span class="grid size-12 place-items-center rounded-full bg-surface text-brand-700 shadow-card">
            <svg lucideIcon="map" [size]="24"></svg>
          </span>
          <p class="font-display text-lg font-semibold text-ink">{{ 'map.consent.title' | translate }}</p>
          <p class="max-w-sm text-sm text-ink-soft">{{ 'map.consent.body' | translate }}</p>
          <button #showButton type="button" class="btn btn-primary btn-sm" (click)="show()">
            <svg lucideIcon="map-pinned" [size]="16"></svg>
            {{ 'map.consent.show' | translate }}
          </button>
          <p class="text-xs text-ink-mute">{{ 'map.consent.remember' | translate }}</p>
        </div>
      }
      @case ('offline') {
        <div
          role="status"
          class="flex flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-edge bg-surface p-6 text-center"
          [style.min-height]="height()"
          data-testid="map-offline"
        >
          <svg lucideIcon="wifi-off" [size]="26" class="text-ink-mute"></svg>
          <p class="font-bold text-ink">{{ 'map.offline.title' | translate }}</p>
          <p class="max-w-sm text-sm text-ink-soft">{{ 'map.offline.body' | translate }}</p>
        </div>
      }
      @case ('failed') {
        <div
          role="alert"
          class="flex flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-edge bg-surface p-6 text-center"
          [style.min-height]="height()"
          data-testid="map-failed"
        >
          <svg lucideIcon="circle-alert" [size]="26" class="text-ink-mute"></svg>
          <p class="font-bold text-ink">{{ 'map.failed.title' | translate }}</p>
          <p class="max-w-sm text-sm text-ink-soft">{{ 'map.failed.body' | translate }}</p>
          <button type="button" class="btn btn-secondary btn-sm" (click)="retry()">
            <svg lucideIcon="refresh-cw" [size]="16"></svg>
            {{ 'map.failed.retry' | translate }}
          </button>
        </div>
      }
      @default {
        <div
          #frame
          tabindex="-1"
          class="relative overflow-hidden rounded-3xl border-2 border-edge outline-none"
          [style.height]="height()"
        >
          <div
            #canvas
            class="ev-map-canvas size-full"
            role="region"
            [attr.aria-label]="label()"
            [attr.aria-describedby]="hintId"
            data-testid="map-canvas"
          ></div>
          @if (phase() === 'loading') {
            <div class="absolute inset-0 z-1000 grid place-items-center bg-surface/85" role="status">
              <span class="flex items-center gap-2 text-sm font-semibold text-ink-soft">
                <svg lucideIcon="loader-circle" [size]="18" class="animate-spin motion-reduce:animate-none"></svg>
                {{ 'map.loading' | translate }}
              </span>
            </div>
          }
        </div>
        <!-- Below the map, not over it: over it, it would hide the zoom buttons or pins. -->
        @if (tilesFailed()) {
          <div
            role="status"
            class="mt-2 flex flex-wrap items-center gap-2 rounded-2xl border-2 border-edge bg-surface p-3 text-sm text-ink"
            data-testid="map-tiles-failed"
          >
            <svg lucideIcon="wifi-off" [size]="16" class="shrink-0"></svg>
            <span class="flex-1">{{ 'map.tilesFailed' | translate }}</span>
            <button type="button" class="btn btn-secondary btn-sm" (click)="retryTiles()">
              {{ 'map.retryTiles' | translate }}
            </button>
          </div>
        }
        <div class="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <p [id]="hintId" class="text-xs text-ink-mute">{{ 'map.keyboard' | translate }}</p>
          <button type="button" class="btn btn-ghost btn-sm" data-testid="map-turn-off" (click)="turnOff()">
            <svg lucideIcon="eye-off" [size]="16"></svg>
            {{ 'map.turnOff' | translate }}
          </button>
        </div>
      }
    }
  `,
})
export class AreaMap {
  private readonly consent = inject(MapConsent);
  private readonly status = inject(AppStatusService);
  private readonly loadLeaflet = inject(LEAFLET_LOADER);
  private readonly tileConfig = inject(MAP_TILES);
  private readonly doc = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  readonly places = input<MapPlace[]>([]);
  /** Accessible name of the map, already translated. */
  readonly label = input.required<string>();
  readonly height = input('20rem');
  readonly placeSelect = output<string>();

  protected readonly hintId = `ev-map-hint-${nextId++}`;
  private readonly canvas = viewChild<ElementRef<HTMLElement>>('canvas');
  private readonly frame = viewChild<ElementRef<HTMLElement>>('frame');
  private readonly showButton = viewChild<ElementRef<HTMLButtonElement>>('showButton');

  private readonly ready = signal(false);
  private readonly failed = signal(false);
  protected readonly tilesFailed = signal(false);

  protected readonly phase = computed<Phase>(() => {
    if (!this.consent.granted()) {
      return 'consent';
    }
    if (this.ready()) {
      return 'ready';
    }
    if (this.failed()) {
      return 'failed';
    }
    return this.status.online() ? 'loading' : 'offline';
  });

  private L: LeafletModule | null = null;
  private map: Leaflet.Map | null = null;
  private tiles: Leaflet.TileLayer | null = null;
  private layer: Leaflet.LayerGroup | null = null;
  private resize: ResizeObserver | null = null;
  private starting = false;
  private tileErrors = 0;
  private tileLoaded = false;
  /** The places on the map now, so the same list is never drawn twice. */
  private drawn: MapPlace[] | null = null;
  /** The pins drawn now, in the order given. */
  private labels: PinLabel[] = [];

  constructor() {
    // Build the map once its box is on the page; tear it down when the box goes away.
    effect(() => {
      const el = this.canvas()?.nativeElement ?? null;
      const phase = this.phase();
      untracked(() => {
        if (el !== this.map?.getContainer() && this.map) {
          this.teardown();
        }
        if (el && phase === 'loading' && !this.starting) {
          void this.start(el);
        }
      });
    });
    // Redraw when the places change.
    effect(() => {
      const places = this.places();
      if (this.ready()) {
        untracked(() => this.draw(places));
      }
    });
    // Back online: fetch the pictures that failed.
    effect(() => {
      if (this.status.online() && untracked(this.tilesFailed)) {
        untracked(() => this.retryTiles());
      }
    });
    inject(DestroyRef).onDestroy(() => this.teardown());
  }

  protected show(): void {
    this.consent.grant();
    afterNextRender(() => this.frame()?.nativeElement.focus(), { injector: this.injector });
  }

  protected retry(): void {
    this.failed.set(false);
  }

  protected retryTiles(): void {
    this.tileErrors = 0;
    this.tilesFailed.set(false);
    this.tiles?.redraw();
  }

  protected turnOff(): void {
    this.consent.revoke();
    afterNextRender(() => this.showButton()?.nativeElement.focus(), { injector: this.injector });
  }

  private async start(el: HTMLElement): Promise<void> {
    this.starting = true;
    try {
      const L = await this.loadLeaflet();
      if (this.canvas()?.nativeElement !== el) {
        return; // the map was closed while Leaflet loaded
      }
      this.L = L;
      this.build(L, el);
      this.ready.set(true);
    } catch {
      this.failed.set(true);
    } finally {
      this.starting = false;
    }
  }

  private build(L: LeafletModule, el: HTMLElement): void {
    const still = this.doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const map = L.map(el, {
      scrollWheelZoom: false,
      zoomAnimation: !still,
      fadeAnimation: !still,
      markerZoomAnimation: !still,
    });
    this.map = map;
    map.on('zoomend', () => this.declutter());
    this.tileErrors = 0;
    this.tileLoaded = false;
    const { url, attribution, maxZoom } = this.tileConfig;
    this.tiles = L.tileLayer(url, { attribution, maxZoom })
      .on('tileload', () => {
        this.tileLoaded = true;
        this.tilesFailed.set(false);
      })
      .on('tileerror', () => {
        this.tileErrors += 1;
        if (!this.tileLoaded && this.tileErrors >= 3) {
          this.tilesFailed.set(true);
        }
      })
      .addTo(map);
    this.draw(this.places());

    const Observer = this.doc.defaultView?.ResizeObserver;
    if (Observer) {
      this.resize = new Observer(() => map.invalidateSize());
      this.resize.observe(el);
    }
  }

  private draw(places: MapPlace[]): void {
    const L = this.L;
    const map = this.map;
    if (!L || !map || places === this.drawn) {
      return;
    }
    this.drawn = places;
    this.layer?.remove();
    this.labels = [];
    const group = L.layerGroup();
    let bounds: Leaflet.LatLngBounds | null = null;

    for (const place of places) {
      const at = L.latLng(place.lat, place.lng);
      const box = at.toBounds((place.radius ?? 1500) * 2);
      bounds = bounds ? bounds.extend(box) : box;
      const soft = place.tone === 'soft';
      if (place.radius) {
        L.circle(at, {
          radius: place.radius,
          className: soft ? 'ev-map-area ev-map-area--soft' : 'ev-map-area',
          interactive: false,
        }).addTo(group);
      }
      if (place.badge || place.caption) {
        const marker = L.marker(at, {
          icon: L.divIcon({
            className: this.pinClass(place),
            html: this.pinElement(place),
            iconSize: place.badge ? [34, 34] : [0, 0],
          }),
          title: place.label,
          alt: place.label,
          keyboard: !!place.selectable,
          interactive: !!place.selectable,
          riseOnHover: !!place.selectable,
        });
        if (place.selectable) {
          marker.on('click', () => this.placeSelect.emit(place.id));
          marker.on('keydown', (e: Leaflet.LeafletKeyboardEvent) => {
            if (e.originalEvent.key === 'Enter' || e.originalEvent.key === ' ') {
              e.originalEvent.preventDefault();
              this.placeSelect.emit(place.id);
            }
          });
        }
        marker.addTo(group);
      }
    }
    group.addTo(map);
    this.layer = group;

    if (bounds) {
      map.fitBounds(bounds, { padding: [28, 28], maxZoom: 11, animate: false });
    } else {
      map.setView(INDIA, 4, { animate: false });
    }
    this.declutter();
  }

  /**
   * Hides a pin's name where it would cover another pin or name, as when nearby cities crowd
   * together on a map of all India. The chosen place keeps its name first, then the others in the
   * order given (the biggest group first on the results map). A hidden name still shows on hover,
   * and the page lists every place as text. Runs after each draw and zoom.
   */
  private declutter(): void {
    const bubbles = this.labels.map((label) => label.bubble?.getBoundingClientRect() ?? null);
    const kept = bubbles.filter((box): box is DOMRect => box !== null);
    const order = this.labels
      .map((label, i) => ({ label, i }))
      .sort((a, b) => Number(b.label.active) - Number(a.label.active));
    for (const { label, i } of order) {
      const caption = label.caption;
      if (!caption) {
        continue;
      }
      const box = caption.getBoundingClientRect();
      const covers = kept.some((other) => other !== bubbles[i] && overlaps(box, other));
      caption.classList.toggle('ev-map-pin__caption--hidden', covers);
      if (!covers) {
        kept.push(box);
      }
    }
  }

  private pinClass(place: MapPlace): string {
    return ['ev-map-pin', place.badge ? '' : 'ev-map-pin--tag', place.active ? 'ev-map-pin--active' : '']
      .filter(Boolean)
      .join(' ');
  }

  /** Built with textContent, so names from the server can never inject markup. */
  private pinElement(place: MapPlace): HTMLElement {
    const root = this.doc.createElement('span');
    const label: PinLabel = { caption: null, bubble: null, active: !!place.active };
    this.labels.push(label);
    if (place.badge) {
      const bubble = (label.bubble = this.doc.createElement('span'));
      bubble.className = place.tone === 'soft' ? 'ev-map-pin__bubble' : 'ev-map-pin__bubble ev-map-pin__bubble--main';
      bubble.textContent = place.badge;
      bubble.setAttribute('aria-hidden', 'true');
      root.appendChild(bubble);
    }
    if (place.caption) {
      const caption = (label.caption = this.doc.createElement('span'));
      caption.className = 'ev-map-pin__caption';
      caption.textContent = place.caption;
      caption.setAttribute('aria-hidden', 'true');
      root.appendChild(caption);
    }
    const name = this.doc.createElement('span');
    name.className = 'sr-only';
    name.textContent = place.label;
    root.appendChild(name);
    return root;
  }

  private teardown(): void {
    this.resize?.disconnect();
    this.resize = null;
    this.map?.remove();
    this.map = null;
    this.tiles = null;
    this.layer = null;
    this.drawn = null;
    this.labels = [];
    this.ready.set(false);
    this.tilesFailed.set(false);
  }
}

import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { MapBox, VendorCard, VendorMapPin } from '../../core/api/api.models';
import {
  AREA_LOCATION_RADIUS_M,
  CITY_AREA_RADIUS_M,
  LatLng,
  cityCentre,
  sameCity,
} from '../../core/geo/city-centres';
import { countKey, CountKeyPipe } from '../../core/i18n/count-key';
import { AreaMap, MapPlace } from '../../shared/ui/area-map';

/** The vendors of one base city on the current results page. */
export interface CityGroup {
  city: string;
  count: number;
  centre: LatLng | null;
}

/** Groups vendors by the city they're based in, biggest group first, then by name. */
export function cityGroups(vendors: readonly Pick<VendorCard, 'city'>[]): CityGroup[] {
  const groups: CityGroup[] = [];
  for (const v of vendors) {
    const name = v.city.trim();
    if (!name) {
      continue;
    }
    const group = groups.find((g) => sameCity(g.city, name));
    if (group) {
      group.count += 1;
    } else {
      groups.push({ city: name, count: 1, centre: cityCentre(name) });
    }
  }
  return groups.sort((a, b) => b.count - a.count || a.city.localeCompare(b.city));
}

/** How far around a city centre to ask for vendor pins, in degrees (about 55 km). */
export const MAP_BOX_PADDING = 0.5;
/** The widest map area to ask for. The server takes 5 degrees; this leaves room for rounding. */
export const MAP_BOX_MAX_SPAN = 4.9;
/** At most this many map requests for one page of results. */
export const MAX_MAP_BOXES = 6;

const round2 = (n: number) => Math.round(n * 100) / 100;
const clamp = (n: number, limit: number) => Math.min(limit, Math.max(-limit, n));

/** Map place ids, so a city named like a vendor slug can't be mistaken for one. */
const CITY_ID = 'city:';
const VENDOR_ID = 'vendor:';

function join(a: MapBox, b: MapBox): MapBox {
  return {
    west: Math.min(a.west, b.west),
    south: Math.min(a.south, b.south),
    east: Math.max(a.east, b.east),
    north: Math.max(a.north, b.north),
  };
}

/**
 * Map areas around the cities of a page of results, to ask the server for vendor pins. Nearby
 * cities share an area while it stays under the server's size limit. Cities with the most vendors
 * come first, and at most {@link MAX_MAP_BOXES} areas are asked for.
 */
export function mapBoxes(vendors: readonly Pick<VendorCard, 'city'>[]): MapBox[] {
  const boxes: MapBox[] = [];
  for (const { centre } of cityGroups(vendors)) {
    if (!centre) {
      continue;
    }
    const around: MapBox = {
      west: round2(clamp(centre.lng - MAP_BOX_PADDING, 180)),
      south: round2(clamp(centre.lat - MAP_BOX_PADDING, 90)),
      east: round2(clamp(centre.lng + MAP_BOX_PADDING, 180)),
      north: round2(clamp(centre.lat + MAP_BOX_PADDING, 90)),
    };
    const i = boxes.findIndex((box) => {
      const both = join(box, around);
      return both.east - both.west <= MAP_BOX_MAX_SPAN && both.north - both.south <= MAP_BOX_MAX_SPAN;
    });
    if (i >= 0) {
      boxes[i] = join(boxes[i], around);
    } else if (boxes.length < MAX_MAP_BOXES) {
      boxes.push(around);
    }
  }
  return boxes;
}

/**
 * Map view of a page of search results. Vendors are shown by base city (an approximate area with a
 * count). Vendors whose location the server knows also get their own pin (an exact spot, or a
 * rough area), which opens their page. Choosing a city, on the map or in the list of buttons,
 * applies the city filter.
 */
@Component({
  selector: 'ev-results-map',
  imports: [TranslatePipe, LucideDynamicIcon, AreaMap, CountKeyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card p-4 sm:p-5" data-testid="results-map">
      <p class="mb-3 text-sm text-ink-soft">
        {{ 'map.results.lead' | evCountKey: vendors().length | translate: { count: vendors().length } }}
      </p>
      @if (places().length) {
        <ev-area-map
          [places]="places()"
          [label]="'map.results.mapLabel' | translate"
          height="22rem"
          (placeSelect)="select($event)"
        />
      }

      <h3 class="mt-4 text-sm font-bold tracking-wide text-ink uppercase">{{ 'map.results.cities' | translate }}</h3>
      <ul class="mt-2 flex flex-wrap gap-2">
        @for (g of groups(); track g.city) {
          <li>
            <button
              type="button"
              class="chip transition-colors"
              [class]="isActive(g.city) ? 'border-edge bg-ink text-cream' : 'bg-surface hover:bg-lavender'"
              [attr.aria-pressed]="isActive(g.city)"
              (click)="choose(g.city)"
            >
              <svg lucideIcon="map-pin" [size]="15"></svg>
              {{ 'map.results.city' | evCountKey: g.count | translate: { city: g.city, count: g.count } }}
              @if (!g.centre) {
                <span class="text-xs opacity-75">· {{ 'map.where.notOnMap' | translate }}</span>
              }
            </button>
          </li>
        }
      </ul>
      <p class="field-hint mt-3">{{ 'map.results.hint' | translate }}</p>
      @if (shownPins().length) {
        <p class="field-hint mt-1" data-testid="results-map-located">
          {{ 'map.results.located' | evCountKey: shownPins().length | translate: { count: shownPins().length } }}
        </p>
      }
    </div>
  `,
})
export class ResultsMap {
  private readonly translate = inject(TranslateService);
  private readonly langChange = toSignal(this.translate.onLangChange, { initialValue: null });

  readonly vendors = input.required<readonly Pick<VendorCard, 'city' | 'slug'>[]>();
  /** Vendor locations from the server. Only those of vendors on this page are drawn. */
  readonly pins = input<readonly VendorMapPin[]>([]);
  /** The city filter in use, if any. */
  readonly city = input<string | undefined>();
  /** A city to filter by, or null to stop filtering by the active one. */
  readonly citySelect = output<string | null>();
  /** The slug of a vendor chosen on the map. */
  readonly vendorSelect = output<string>();

  protected readonly groups = computed(() => cityGroups(this.vendors()));
  /** One pin per vendor on this page, in the order the server sent them. */
  protected readonly shownPins = computed(() => {
    const onPage = new Set(this.vendors().map((v) => v.slug));
    const seen = new Set<string>();
    return this.pins().filter((p) => {
      const usable =
        onPage.has(p.slug) &&
        !seen.has(p.slug) &&
        Number.isFinite(p.location?.latitude) &&
        Number.isFinite(p.location?.longitude);
      if (usable) {
        seen.add(p.slug);
      }
      return usable;
    });
  });
  protected readonly places = computed<MapPlace[]>(() => {
    this.langChange();
    const cities = this.groups()
      .filter((g): g is CityGroup & { centre: LatLng } => g.centre !== null)
      .map((g) => ({
        id: CITY_ID + g.city,
        lat: g.centre.lat,
        lng: g.centre.lng,
        radius: CITY_AREA_RADIUS_M,
        badge: String(g.count),
        caption: g.city,
        selectable: true,
        active: this.isActive(g.city),
        label: String(
          this.translate.instant(countKey(this.isActive(g.city) ? 'map.results.pinActive' : 'map.results.pin', g.count), {
            city: g.city,
            count: g.count,
          }),
        ),
      }));
    const vendors = this.shownPins().map((p): MapPlace => {
      const exact = p.location.precision === 'EXACT';
      const name = p.businessName;
      return {
        id: VENDOR_ID + p.slug,
        lat: p.location.latitude,
        lng: p.location.longitude,
        radius: exact ? undefined : AREA_LOCATION_RADIUS_M,
        badge: exact ? name.trim().charAt(0).toUpperCase() || '•' : undefined,
        caption: name,
        selectable: true,
        label: String(this.translate.instant(exact ? 'map.results.vendorExact' : 'map.results.vendorNear', { name })),
      };
    });
    return [...cities, ...vendors];
  });

  protected isActive(city: string): boolean {
    const active = this.city();
    return !!active && sameCity(active, city);
  }

  /** A place chosen on the map: a vendor opens their page, a city filters by it. */
  protected select(id: string): void {
    if (id.startsWith(VENDOR_ID)) {
      this.vendorSelect.emit(id.slice(VENDOR_ID.length));
    } else if (id.startsWith(CITY_ID)) {
      this.choose(id.slice(CITY_ID.length));
    }
  }

  protected choose(city: string): void {
    this.citySelect.emit(this.isActive(city) ? null : city);
  }
}

import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { VendorDetail, VendorLocation } from '../../core/api/api.models';
import { CITY_AREA_RADIUS_M, cityCentre, sameCity } from '../../core/geo/city-centres';
import { AreaMap, MapPlace } from '../../shared/ui/area-map';

/** One city the vendor works in, as listed next to the map. */
export interface WhereRow {
  name: string;
  /** The city the business is based in. */
  base: boolean;
  /** Whether the map knows the city, so it can draw its approximate area. */
  mapped: boolean;
}

/** How far an `AREA` location reaches: a neighbourhood, never a street address. */
export const AREA_LOCATION_RADIUS_M = 1_500;

/** The base city first, then each other service area once (spellings like "Bangalore" merge). */
export function whereRows(city: string, serviceAreas: readonly string[]): WhereRow[] {
  const rows: WhereRow[] = [];
  const add = (raw: string, base: boolean) => {
    const name = raw.trim();
    if (name && !rows.some((r) => sameCity(r.name, name))) {
      rows.push({ name, base, mapped: cityCentre(name) !== null });
    }
  };
  add(city, true);
  serviceAreas.forEach((area) => add(area, false));
  return rows;
}

type Translate = (key: string, params?: Record<string, unknown>) => string;

/**
 * What to draw: an approximate circle for every city the map knows, and the vendor's own location
 * when the server sends one (an exact pin, or a small circle for an `AREA`).
 */
export function wherePlaces(
  rows: readonly WhereRow[],
  location: VendorLocation | null | undefined,
  businessName: string,
  t: Translate,
): MapPlace[] {
  const places: MapPlace[] = [];
  for (const row of rows) {
    const centre = cityCentre(row.name);
    if (!centre) {
      continue;
    }
    places.push({
      id: `city:${row.name}`,
      lat: centre.lat,
      lng: centre.lng,
      radius: CITY_AREA_RADIUS_M,
      tone: row.base ? 'main' : 'soft',
      // With its own location pin, the base city needs no second name tag.
      caption: row.base && location ? undefined : row.name,
      label: t(row.base ? 'map.where.placeBase' : 'map.where.placeArea', { city: row.name }),
    });
  }
  if (location && Number.isFinite(location.latitude) && Number.isFinite(location.longitude)) {
    const exact = location.precision === 'EXACT';
    places.push({
      id: 'location',
      lat: location.latitude,
      lng: location.longitude,
      radius: exact ? undefined : AREA_LOCATION_RADIUS_M,
      badge: exact ? (businessName.trim().charAt(0).toUpperCase() || '•') : undefined,
      caption: businessName,
      label: t(exact ? 'map.where.placeExact' : 'map.where.placeNear', { name: businessName }),
    });
  }
  return places;
}

/** "Where they work" on a vendor's page: the cities as a list, and the same on a map. */
@Component({
  selector: 'ev-vendor-where',
  imports: [TranslatePipe, LucideDynamicIcon, AreaMap],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let v = vendor();
    <section id="where" class="container-page py-12" aria-labelledby="where-title">
      <div class="grid gap-8 lg:grid-cols-[1fr_1.3fr] lg:items-start">
        <div>
          <h2 id="where-title" class="section-title">{{ 'map.where.title' | translate }}</h2>
          <p class="section-lead">
            {{ (rows().length > 1 ? 'map.where.leadAreas' : 'map.where.lead') | translate: { name: v.businessName, city: v.city } }}
          </p>

          <ul class="mt-6 flex flex-col gap-2" data-testid="where-list">
            @if (location(); as loc) {
              <li class="flex items-center gap-3 rounded-2xl border-2 border-edge bg-surface px-4 py-3">
                <span class="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-cream">
                  <svg lucideIcon="map-pinned" [size]="16"></svg>
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block font-bold text-ink">{{ v.businessName }}</span>
                  <span class="block text-sm text-ink-soft">
                    {{ (loc.precision === 'EXACT' ? 'map.where.exact' : 'map.where.near') | translate }}
                  </span>
                </span>
              </li>
            }
            @for (row of rows(); track row.name) {
              <li class="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-edge bg-surface px-4 py-3">
                <span
                  class="grid size-9 shrink-0 place-items-center rounded-full"
                  [class]="row.base ? 'bg-brand-600 text-white' : 'bg-peach text-ink'"
                >
                  <svg [lucideIcon]="row.base ? 'store' : 'map-pin'" [size]="16"></svg>
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block font-bold text-ink">{{ row.name }}</span>
                  <span class="block text-sm text-ink-soft">
                    {{ (row.base ? 'map.where.base' : 'map.where.serves') | translate }}
                  </span>
                </span>
                <span class="badge" [class]="row.mapped ? 'bg-lavender text-brand-800' : 'bg-cream text-ink-mute'">
                  {{ (row.mapped ? 'map.where.approx' : 'map.where.notOnMap') | translate }}
                </span>
              </li>
            }
          </ul>

          <p class="field-hint mt-4 flex items-start gap-1.5">
            <svg lucideIcon="shield-check" [size]="15" class="mt-0.5 shrink-0"></svg>
            {{ 'map.where.privacy' | translate }}
          </p>
        </div>

        @if (places().length) {
          <div>
            <ev-area-map
              [places]="places()"
              [label]="'map.where.mapLabel' | translate: { name: v.businessName }"
              height="22rem"
            />
            <p class="field-hint mt-1">{{ 'map.approxNote' | translate }}</p>
          </div>
        } @else {
          <div class="card flex items-start gap-3 p-5 text-sm text-ink-soft" data-testid="where-no-map">
            <svg lucideIcon="map" [size]="20" class="shrink-0 text-ink-mute"></svg>
            {{ 'map.where.noMap' | translate }}
          </div>
        }
      </div>
    </section>
  `,
})
export class VendorWhere {
  private readonly translate = inject(TranslateService);
  /** Changes after a new language has loaded, so map labels follow it. */
  private readonly langChange = toSignal(this.translate.onLangChange, { initialValue: null });

  readonly vendor = input.required<Pick<VendorDetail, 'businessName' | 'city' | 'serviceAreas' | 'location'>>();

  protected readonly location = computed(() => this.vendor().location ?? null);
  protected readonly rows = computed(() => whereRows(this.vendor().city, this.vendor().serviceAreas));
  protected readonly places = computed(() => {
    this.langChange();
    const v = this.vendor();
    return wherePlaces(this.rows(), v.location, v.businessName, (key, params) =>
      String(this.translate.instant(key, params)),
    );
  });
}

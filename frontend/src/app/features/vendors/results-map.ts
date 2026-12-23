import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { VendorCard } from '../../core/api/api.models';
import { CITY_AREA_RADIUS_M, LatLng, cityCentre, sameCity } from '../../core/geo/city-centres';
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

/**
 * Map view of a page of search results. Vendors are shown by base city (an approximate area with a
 * count), because the server doesn't send vendor coordinates yet. Choosing a city, on the map or in
 * the list of buttons, applies the city filter.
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
          (placeSelect)="choose($event)"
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
    </div>
  `,
})
export class ResultsMap {
  private readonly translate = inject(TranslateService);
  private readonly langChange = toSignal(this.translate.onLangChange, { initialValue: null });

  readonly vendors = input.required<readonly Pick<VendorCard, 'city'>[]>();
  /** The city filter in use, if any. */
  readonly city = input<string | undefined>();
  /** A city to filter by, or null to stop filtering by the active one. */
  readonly citySelect = output<string | null>();

  protected readonly groups = computed(() => cityGroups(this.vendors()));
  protected readonly places = computed<MapPlace[]>(() => {
    this.langChange();
    return this.groups()
      .filter((g): g is CityGroup & { centre: LatLng } => g.centre !== null)
      .map((g) => ({
        id: g.city,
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
  });

  protected isActive(city: string): boolean {
    const active = this.city();
    return !!active && sameCity(active, city);
  }

  protected choose(city: string): void {
    this.citySelect.emit(this.isActive(city) ? null : city);
  }
}

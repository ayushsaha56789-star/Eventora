import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import { VendorCard, VendorSearchParams } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { FavouriteApi, VendorApi } from '../../core/api/eventora-api';
import { ShortlistApi } from '../../core/api/team-api';
import { SHORTLIST_NOTE_MAX, ShortlistItem } from '../../core/api/team.models';
import { PricePipe } from '../../shared/pipes/price.pipe';
import { CategoryVisual } from '../../shared/ui/category-visual';
import { DemoBadge } from '../../shared/ui/demo-badge';
import { EmptyState, ErrorState, FormAlert } from '../../shared/ui/status-blocks';

type Source = 'saved' | 'search';

/** A vendor to put forward: the fields both a saved vendor and a search result have. */
type PickedVendor = Pick<VendorCard, 'slug' | 'businessName' | 'city' | 'primaryCategory' | 'coverImageUrl' | 'demo'>;

const SEARCH_SIZE = 12;

/**
 * Puts a vendor, or one of its packages, on the event's shortlist. The vendor comes from the
 * member's saved vendors or a search (in the event's city by default); the package list is the
 * vendor's live one. Options already on the shortlist can't be chosen twice.
 */
@Component({
  selector: 'ev-shortlist-picker',
  imports: [LucideDynamicIcon, TranslatePipe, PricePipe, CategoryVisual, DemoBadge, EmptyState, ErrorState, FormAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rounded-card border border-line bg-raised p-4 sm:p-5" role="group" [attr.aria-labelledby]="uid + '-title'">
      <div class="flex items-start justify-between gap-3">
        <h3 [id]="uid + '-title'" class="font-medium text-ink">
          {{ (chosen() ? 'team.shortlist.picker.packageTitle' : 'team.shortlist.picker.title') | translate: { name: chosen()?.businessName } }}
        </h3>
        <button type="button" class="btn btn-ghost btn-icon btn-sm" [attr.aria-label]="'common.cancel' | translate" (click)="closed.emit()">
          <svg lucideIcon="x" [size]="18"></svg>
        </button>
      </div>

      @if (chosen(); as v) {
        <!-- Step 2: which package, and a note -->
        <button type="button" class="mt-2 inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline" (click)="chosen.set(null)">
          <svg lucideIcon="arrow-left" [size]="14"></svg>
          {{ 'team.shortlist.picker.otherVendor' | translate }}
        </button>

        @if (detail.isLoading()) {
          <div class="mt-4 flex flex-col gap-2" aria-busy="true">
            <div class="skeleton h-12 rounded-control"></div>
            <div class="skeleton h-12 rounded-control"></div>
          </div>
        } @else if (detailError(); as err) {
          <div class="mt-4"><ev-error-state [error]="err" (retry)="detail.reload()" /></div>
        } @else if (detail.hasValue()) {
          <fieldset class="mt-4">
            <legend class="field-label">{{ 'team.shortlist.picker.whichPackage' | translate }}</legend>
            <ul class="mt-1 flex flex-col gap-2">
              @for (p of packages(); track p.id) {
                @let taken = takenPackages().has(p.id);
                <li>
                  <label
                    class="flex cursor-pointer items-start gap-3 rounded-control border border-line bg-surface p-3 has-[:checked]:border-brand-500 has-[:checked]:ring-2 has-[:checked]:ring-brand-200"
                    [class.opacity-60]="taken"
                  >
                    <input
                      type="radio"
                      class="mt-1"
                      [name]="uid + '-pkg'"
                      [checked]="choice() === p.id"
                      [disabled]="taken"
                      (change)="choice.set(p.id)"
                    />
                    <span class="min-w-0 flex-1">
                      <span class="flex flex-wrap items-center gap-2 font-medium text-ink">
                        {{ p.name }}
                        @if (p.demo) {
                          <ev-demo-badge />
                        }
                      </span>
                      <span class="block text-sm text-ink-soft">
                        {{ p.serviceTitle }} ·
                        @if (p.demo) {
                          {{ 'price.samplePrice' | translate }}:
                        }
                        {{ p.price | price: p.priceUnit }}
                      </span>
                      @if (taken) {
                        <span class="mt-1 block text-xs font-medium text-ink-mute">{{ 'team.shortlist.picker.already' | translate }}</span>
                      }
                    </span>
                  </label>
                </li>
              } @empty {
                <li class="text-sm text-ink-soft">{{ 'team.shortlist.picker.noPackages' | translate }}</li>
              }
              <li>
                <label
                  class="flex cursor-pointer items-start gap-3 rounded-control border border-line bg-surface p-3 has-[:checked]:border-brand-500 has-[:checked]:ring-2 has-[:checked]:ring-brand-200"
                  [class.opacity-60]="vendorTaken()"
                >
                  <input
                    type="radio"
                    class="mt-1"
                    [name]="uid + '-pkg'"
                    [checked]="choice() === null"
                    [disabled]="vendorTaken()"
                    (change)="choice.set(null)"
                  />
                  <span>
                    <span class="block font-medium text-ink">{{ 'team.shortlist.picker.anyPackage' | translate }}</span>
                    <span class="block text-sm text-ink-soft">{{ 'team.shortlist.picker.anyPackageHint' | translate }}</span>
                    @if (vendorTaken()) {
                      <span class="mt-1 block text-xs font-medium text-ink-mute">{{ 'team.shortlist.picker.already' | translate }}</span>
                    }
                  </span>
                </label>
              </li>
            </ul>
          </fieldset>

          <div class="mt-4">
            <label [for]="uid + '-note'" class="field-label">
              {{ 'team.shortlist.picker.note' | translate }}
              <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
            </label>
            <textarea
              [id]="uid + '-note'"
              class="input min-h-20"
              rows="2"
              [attr.maxlength]="noteMax"
              [value]="note()"
              (input)="note.set($any($event.target).value)"
              [attr.aria-describedby]="uid + '-note-hint'"
              [placeholder]="'team.shortlist.picker.notePlaceholder' | translate"
            ></textarea>
            <p [id]="uid + '-note-hint'" class="field-hint">
              {{ 'team.shortlist.picker.noteCount' | translate: { count: note().length, max: noteMax } }}
            </p>
          </div>

          @if (saveError(); as err) {
            <div class="mt-3">
              <ev-form-alert tone="danger">{{ err.i18nKey | translate: { fallback: err.message } }}</ev-form-alert>
            </div>
          }

          <div class="mt-4 flex flex-wrap gap-2">
            <button type="button" class="btn btn-primary btn-sm" [disabled]="saving() || choice() === undefined" (click)="add(v)">
              @if (saving()) {
                <svg lucideIcon="loader-circle" [size]="16" class="animate-spin"></svg>
              } @else {
                <svg lucideIcon="plus" [size]="16"></svg>
              }
              {{ 'team.shortlist.picker.add' | translate }}
            </button>
            <button type="button" class="btn btn-ghost btn-sm" (click)="closed.emit()">{{ 'common.cancel' | translate }}</button>
          </div>
        }
      } @else {
        <!-- Step 1: which vendor -->
        <div class="mt-3 flex flex-wrap gap-2" role="group" [attr.aria-label]="'team.shortlist.picker.from' | translate">
          @for (s of sources; track s) {
            <button type="button" class="chip" [attr.aria-pressed]="source() === s" (click)="source.set(s)">
              <svg [lucideIcon]="s === 'saved' ? 'heart' : 'search'" [size]="14"></svg>
              {{ 'team.shortlist.picker.' + s | translate }}
            </button>
          }
        </div>

        @if (source() === 'search') {
          <form class="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end" (submit)="$event.preventDefault(); search()" role="search">
            <div class="flex-1">
              <label [for]="uid + '-q'" class="field-label">{{ 'team.shortlist.picker.query' | translate }}</label>
              <input
                [id]="uid + '-q'"
                class="input"
                type="search"
                maxlength="100"
                [value]="query()"
                (input)="query.set($any($event.target).value)"
                [placeholder]="'team.shortlist.picker.queryPlaceholder' | translate"
              />
            </div>
            <button type="submit" class="btn btn-secondary btn-sm h-11">
              <svg lucideIcon="search" [size]="16"></svg>
              {{ 'team.shortlist.picker.searchButton' | translate }}
            </button>
          </form>
          @if (city()) {
            <label class="mt-2 inline-flex items-center gap-2 text-sm text-ink-soft">
              <input type="checkbox" [checked]="onlyCity()" (change)="onlyCity.set($any($event.target).checked); rerun()" />
              {{ 'team.shortlist.picker.onlyCity' | translate: { city: city() } }}
            </label>
          }
        }

        <div class="mt-4">
          @let list = source() === 'saved' ? saved : results;
          @if (list.isLoading()) {
            <div class="flex flex-col gap-2" aria-busy="true">
              <div class="skeleton h-16 rounded-control"></div>
              <div class="skeleton h-16 rounded-control"></div>
            </div>
          } @else if (listError(); as err) {
            <ev-error-state [error]="err" (retry)="list.reload()" />
          } @else if (source() === 'search' && !searchParams()) {
            <p class="text-sm text-ink-soft">{{ 'team.shortlist.picker.searchHint' | translate }}</p>
          } @else {
            <ul class="flex flex-col gap-2">
              @for (v of vendors(); track v.slug) {
                <li class="flex items-center gap-3 rounded-control border border-line bg-surface p-2.5">
                  <div class="size-14 shrink-0 overflow-hidden rounded-xl">
                    <ev-category-visual [imageUrl]="v.coverImageUrl" [icon]="v.primaryCategory.icon" [seed]="v.slug" [compact]="true" />
                  </div>
                  <div class="min-w-0 flex-1">
                    <p class="flex flex-wrap items-center gap-2 font-medium text-ink">
                      <span class="truncate">{{ v.businessName }}</span>
                      @if (v.demo) {
                        <ev-demo-badge />
                      }
                    </p>
                    <p class="truncate text-sm text-ink-soft">
                      {{ 'cat.vendor.' + v.primaryCategory.code | translate: { fallback: v.primaryCategory.name } }} · {{ v.city }}
                    </p>
                  </div>
                  <button type="button" class="btn btn-secondary btn-sm" (click)="choose(v)" [attr.aria-label]="'team.shortlist.picker.chooseNamed' | translate: { name: v.businessName }">
                    {{ 'team.shortlist.picker.choose' | translate }}
                  </button>
                </li>
              } @empty {
                @if (source() === 'saved') {
                  <ev-empty-state icon="heart" [heading]="'team.shortlist.picker.noSaved' | translate" [body]="'team.shortlist.picker.noSavedBody' | translate" />
                } @else {
                  <ev-empty-state icon="search" [heading]="'team.shortlist.picker.noResults' | translate" [body]="'team.shortlist.picker.noResultsBody' | translate" />
                }
              }
            </ul>
          }
        </div>
      }
    </div>
  `,
})
export class ShortlistPicker {
  private static nextId = 0;
  protected readonly uid = `ev-sp-${ShortlistPicker.nextId++}`;

  private readonly vendorApi = inject(VendorApi);
  private readonly favouriteApi = inject(FavouriteApi);
  private readonly shortlistApi = inject(ShortlistApi);

  readonly eventId = input.required<number>();
  /** The event's city, to search there first. */
  readonly city = input<string | null>(null);
  /** What is on the shortlist already. */
  readonly items = input<readonly ShortlistItem[]>([]);
  readonly added = output<ShortlistItem>();
  readonly closed = output<void>();

  protected readonly sources: readonly Source[] = ['saved', 'search'];
  protected readonly noteMax = SHORTLIST_NOTE_MAX;
  protected readonly source = signal<Source>('saved');

  // ---- Step 1 ----

  protected readonly saved = rxResource({ stream: () => this.favouriteApi.list() });

  protected readonly query = signal('');
  protected readonly onlyCity = signal(true);
  protected readonly searchParams = signal<VendorSearchParams | undefined>(undefined);
  protected readonly results = rxResource({
    params: () => this.searchParams(),
    stream: ({ params }) => this.vendorApi.search(params),
  });

  protected readonly vendors = computed<PickedVendor[]>(() => {
    if (this.source() === 'saved') {
      return this.saved.hasValue() ? this.saved.value().map((f) => f.vendor) : [];
    }
    return this.results.hasValue() ? this.results.value().items : [];
  });

  protected readonly listError = computed<ApiError | null>(() => {
    const err = this.source() === 'saved' ? this.saved.error() : this.results.error();
    return err ? toApiError(err) : null;
  });

  protected search(): void {
    const q = this.query().trim();
    const city = this.onlyCity() ? this.city() : null;
    this.searchParams.set({ q: q || undefined, city: city || undefined, size: SEARCH_SIZE });
  }

  /** The "only in this city" box changes an existing search straight away. */
  protected rerun(): void {
    if (this.searchParams()) {
      this.search();
    }
  }

  // ---- Step 2 ----

  protected readonly chosen = signal<PickedVendor | null>(null);
  protected readonly detail = rxResource({
    params: () => this.chosen()?.slug,
    stream: ({ params }) => this.vendorApi.detail(params),
  });
  protected readonly detailError = computed<ApiError | null>(() => {
    const err = this.detail.error();
    return err ? toApiError(err) : null;
  });

  protected readonly packages = computed(() => {
    if (!this.detail.hasValue()) {
      return [];
    }
    return this.detail.value().services.flatMap((s) => s.packages.map((p) => ({ ...p, serviceTitle: s.title })));
  });

  protected readonly takenPackages = computed(
    () => new Set(this.items().flatMap((i) => (i.package ? [i.package.id] : []))),
  );
  protected readonly vendorTaken = computed(() => {
    const slug = this.chosen()?.slug;
    return this.items().some((i) => i.package === null && i.vendor.slug === slug);
  });

  /** A package id, null for the vendor in general, undefined while nothing can be chosen. */
  protected readonly choice = linkedSignal<number | null | undefined>(() => {
    if (!this.detail.hasValue()) {
      return undefined;
    }
    const free = this.packages().find((p) => !this.takenPackages().has(p.id));
    if (free) {
      return free.id;
    }
    return this.vendorTaken() ? undefined : null;
  });

  protected readonly note = signal('');
  protected readonly saving = signal(false);
  protected readonly saveError = signal<ApiError | null>(null);

  protected choose(v: PickedVendor): void {
    this.saveError.set(null);
    this.note.set('');
    this.chosen.set(v);
  }

  protected add(v: PickedVendor): void {
    const packageId = this.choice();
    if (this.saving() || packageId === undefined) {
      return;
    }
    const note = this.note().trim().slice(0, SHORTLIST_NOTE_MAX);
    this.saving.set(true);
    this.saveError.set(null);
    this.shortlistApi
      .add(this.eventId(), { vendorSlug: v.slug, packageId, note: note || null })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (item) => this.added.emit(item),
        error: (err: unknown) => this.saveError.set(toApiError(err)),
      });
  }
}

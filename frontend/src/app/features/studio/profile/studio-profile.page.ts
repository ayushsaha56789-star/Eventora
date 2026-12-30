import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { LocationPrecision, VendorCategory } from '../../../core/api/api.models';
import { ApiError, isEndpointPending, toApiError } from '../../../core/api/api-error';
import { CatalogApi, VendorApi } from '../../../core/api/eventora-api';
import { StudioApi } from '../../../core/api/studio-api';
import { PROFILE_LIMITS, VendorProfileForm } from '../../../core/api/studio.models';
import { CITY_SUGGESTIONS } from '../../../core/cities';
import { NoticeService } from '../../../core/notice/notice.service';
import { FieldMessage, applyServerErrors, describeErrors, notBlank, wholeNumber } from '../../../shared/forms/validators';
import { EvDateTimePipe } from '../../../shared/pipes/date-time.pipes';
import { CategoryVisual } from '../../../shared/ui/category-visual';
import { DemoBadge } from '../../../shared/ui/demo-badge';
import { PendingFeature } from '../../../shared/ui/pending-feature';
import { ErrorState, FormAlert } from '../../../shared/ui/status-blocks';
import { ActionErrorAlert, ActionRunner, STALE_CODES } from '../../bookings/booking-action';
import { DashboardHeading } from '../../dashboard/dashboard-heading';
import { AreaChips } from './area-chips';
import { ProfileSection } from './profile-section';
import {
  PROFILE_MIN,
  ProfileValues,
  areaNotBase,
  httpsUrl,
  indianMobile,
  instagramHandle,
  listFieldErrors,
  maxItems,
  minTrimmed,
  sameProfile,
  stripAt,
  toRequest,
  valuesOf,
} from './profile-form';
import { VerificationBanner } from './verification-banner';

/** A description this long reads like a real introduction. */
export const DESCRIPTION_GOOD_LENGTH = 80;

const EMPTY_VALUES: ProfileValues = {
  businessName: '',
  tagline: '',
  description: '',
  primaryCategory: '',
  categories: [],
  city: '',
  serviceAreas: [],
  address: '',
  locationPrecision: 'AREA',
  phone: '',
  email: '',
  website: '',
  instagram: '',
  yearsInBusiness: null,
  cancellationPolicy: '',
};

/** One line of the "profile strength" checklist: a field to jump to, or a page to visit. */
interface StrengthItem {
  key: string;
  done: boolean;
  target?: string;
  link?: string;
}

/**
 * The vendor's business profile: what customers see on the public page (name, story, categories,
 * cities, links, policy) plus private contact details for the Eventora team. Saves with the
 * profile's version, so two tabs can't silently overwrite each other.
 */
@Component({
  selector: 'ev-studio-profile-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    EvDateTimePipe,
    CategoryVisual,
    DemoBadge,
    PendingFeature,
    ErrorState,
    FormAlert,
    ActionErrorAlert,
    DashboardHeading,
    AreaChips,
    ProfileSection,
    VerificationBanner,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './studio-profile.page.html',
  host: { '(window:beforeunload)': 'warnBeforeLeaving($event)' },
})
export class StudioProfilePage {
  private readonly studio = inject(StudioApi);
  private readonly catalog = inject(CatalogApi);
  private readonly vendors = inject(VendorApi);
  private readonly notices = inject(NoticeService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly limits = PROFILE_LIMITS;
  protected readonly cities = CITY_SUGGESTIONS;
  protected readonly goodDescription = DESCRIPTION_GOOD_LENGTH;
  /** Rough area first: it is the default and the safe choice for a home business. */
  protected readonly precisionOptions: readonly LocationPrecision[] = ['AREA', 'EXACT'];
  /** What the editor will cover once the server part is live (pending fallback). */
  protected readonly comingSoon = ['basics', 'categories', 'areas', 'contact', 'online', 'policy'] as const;

  // ---- Loading ----

  protected readonly profile = rxResource({ stream: () => this.studio.profile() });
  private readonly profileError = computed<ApiError | null>(() => {
    const err = this.profile.error();
    return err ? toApiError(err) : null;
  });
  /** The profile endpoint isn't live yet: show what the dashboard already knows instead. */
  protected readonly pending = computed(() => isEndpointPending(this.profileError()));
  protected readonly loadError = computed(() => (this.pending() ? null : this.profileError()));

  /** Read-only summary for the pending fallback (a live endpoint). */
  protected readonly summary = rxResource({
    params: () => (this.pending() ? true : undefined),
    stream: () => this.vendors.myDashboard(),
  });
  protected readonly summaryError = computed<ApiError | null>(() => {
    const err = this.summary.error();
    return err ? toApiError(err) : null;
  });

  protected readonly categories = rxResource({
    params: () => (this.profile.hasValue() ? true : undefined),
    stream: () => this.catalog.vendorCategories(),
  });
  protected readonly categoriesFailed = computed(() => this.categories.error() !== undefined);
  /** The catalog, plus the profile's own categories in case the catalog didn't load. */
  protected readonly categoryOptions = computed<VendorCategory[]>(() => {
    const options = new Map<string, VendorCategory>();
    const catalog = this.categories.hasValue() ? this.categories.value() : [];
    const own = this.profile.hasValue() ? [this.profile.value().primaryCategory, ...this.profile.value().categories] : [];
    for (const c of [...catalog, ...own]) {
      if (!options.has(c.code)) {
        options.set(c.code, c);
      }
    }
    return [...options.values()];
  });

  // ---- The form ----

  protected readonly form = this.fb.group({
    businessName: [
      '',
      [Validators.required, notBlank, minTrimmed(PROFILE_MIN.businessName), Validators.maxLength(PROFILE_LIMITS.businessName)],
    ],
    tagline: ['', [Validators.maxLength(PROFILE_LIMITS.tagline)]],
    description: ['', [Validators.maxLength(PROFILE_LIMITS.description)]],
    primaryCategory: ['', [Validators.required]],
    categories: this.fb.control<string[]>([], [maxItems(PROFILE_LIMITS.categories, 'categoriesMax')]),
    city: ['', [Validators.required, notBlank, minTrimmed(PROFILE_MIN.city), Validators.maxLength(PROFILE_LIMITS.city)]],
    serviceAreas: this.fb.control<string[]>([], [maxItems(PROFILE_LIMITS.serviceAreas, 'areasMax'), areaNotBase]),
    address: ['', [Validators.maxLength(PROFILE_LIMITS.address)]],
    locationPrecision: this.fb.control<LocationPrecision>('AREA'),
    phone: ['', [Validators.maxLength(PROFILE_LIMITS.phone), indianMobile]],
    email: ['', [Validators.maxLength(PROFILE_LIMITS.email), Validators.email]],
    website: ['', [Validators.maxLength(PROFILE_LIMITS.website), httpsUrl]],
    instagram: ['', [Validators.maxLength(PROFILE_LIMITS.instagram), instagramHandle]],
    yearsInBusiness: this.fb.control<number | null>(null, [
      Validators.min(0),
      Validators.max(PROFILE_LIMITS.yearsInBusiness),
      wholeNumber,
    ]),
    cancellationPolicy: ['', [Validators.maxLength(PROFILE_LIMITS.cancellationPolicy)]],
  });

  /** What the form holds right now, as a signal (counters, preview, strength). */
  protected readonly values = signal<ProfileValues>(EMPTY_VALUES);
  /** What the server last sent, to tell whether anything changed. */
  private readonly loaded = signal<ProfileValues | null>(null);
  protected readonly changed = computed(() => {
    const loaded = this.loaded();
    return loaded !== null && !sameProfile(this.values(), loaded);
  });
  protected readonly tried = signal(false);
  private previousPrimary = '';

  // ---- Saving ----

  protected readonly runner = new ActionRunner();
  /** The save endpoint isn't live yet: nothing was saved. */
  protected readonly savePending = signal(false);
  /** Server field errors that don't belong to a field on this page. */
  protected readonly otherProblems = signal<string[]>([]);
  protected readonly discarded = signal(false);
  protected readonly stale = computed(() => {
    const err = this.runner.error();
    return err !== null && STALE_CODES.has(err.code);
  });

  // ---- Side panel ----

  protected readonly primary = computed(() =>
    this.categoryOptions().find((c) => c.code === this.values().primaryCategory) ?? null,
  );
  protected readonly strength = computed(() => {
    const v = this.values();
    const cover = this.profile.hasValue() ? this.profile.value().coverImageUrl : null;
    const items: StrengthItem[] = [
      { key: 'tagline', done: v.tagline.trim() !== '', target: 'sp-tagline' },
      { key: 'description', done: v.description.trim().length >= DESCRIPTION_GOOD_LENGTH, target: 'sp-description' },
      { key: 'areas', done: v.serviceAreas.length > 0, target: 'sp-areas' },
      { key: 'online', done: v.website.trim() !== '' || stripAt(v.instagram) !== '', target: 'sp-website' },
      { key: 'years', done: v.yearsInBusiness !== null, target: 'sp-years' },
      { key: 'policy', done: v.cancellationPolicy.trim() !== '', target: 'sp-policy' },
      { key: 'cover', done: !!cover, link: '/vendor/photos' },
    ];
    const done = items.filter((i) => i.done).length;
    return { items, done, total: items.length, percent: Math.round((done / items.length) * 100) };
  });

  constructor() {
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.values.set(this.form.getRawValue());
      this.discarded.set(false);
    });
    // A new main category joins the list; at the limit it takes the old main one's place.
    this.form.controls.primaryCategory.valueChanges.pipe(takeUntilDestroyed()).subscribe((code) => {
      const previous = this.previousPrimary;
      this.previousPrimary = code;
      const current = this.form.controls.categories.value;
      if (code === '' || current.includes(code)) {
        return;
      }
      const next =
        current.length >= PROFILE_LIMITS.categories ? [...current.filter((c) => c !== previous), code] : [...current, code];
      this.form.controls.categories.setValue(next);
    });
    // The base city and the service areas are checked against each other.
    this.form.controls.city.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.form.controls.serviceAreas.updateValueAndValidity({ emitEvent: false }));

    // Fill the form whenever the server sends the profile (first load, reload, after saving).
    effect(() => {
      if (this.profile.hasValue()) {
        const p = this.profile.value();
        untracked(() => this.fill(p));
      }
    });
  }

  // ---- Template helpers ----

  protected message(control: AbstractControl, requiredKey = 'validation.invalid'): FieldMessage | null {
    if (!(control.invalid && (control.touched || this.tried()))) {
      return null;
    }
    const errors = control.errors;
    const minlength = errors?.['minlength'] as { requiredLength: number } | undefined;
    const clash = errors?.['areaIsBase'] as { area: string } | undefined;
    return describeErrors(errors, requiredKey, {
      minlength: { key: 'studioProfile.validation.tooShort', params: { min: minlength?.requiredLength ?? 0 } },
      mobile: { key: 'studioProfile.validation.phone' },
      email: { key: 'validation.email' },
      https: { key: 'studioProfile.validation.website' },
      instagram: { key: 'studioProfile.validation.instagram' },
      categoriesMax: { key: 'studioProfile.validation.categoriesMax', params: { max: PROFILE_LIMITS.categories } },
      areasMax: { key: 'studioProfile.validation.areasMax', params: { max: PROFILE_LIMITS.serviceAreas } },
      areaIsBase: { key: 'studioProfile.validation.areaIsBase', params: { area: clash?.area ?? '' } },
    });
  }

  /** "120 / 160", turning amber near the limit. */
  protected counterClass(length: number, max: number): string {
    return length > max ? 'text-danger' : length >= max * 0.9 ? 'text-warning' : 'text-ink-mute';
  }

  protected isPicked(code: string): boolean {
    return this.values().categories.includes(code);
  }

  protected toggleCategory(code: string): void {
    const control = this.form.controls.categories;
    const current = control.value;
    if (code === this.form.controls.primaryCategory.value) {
      return;
    }
    if (current.includes(code)) {
      control.setValue(current.filter((c) => c !== code));
    } else if (current.length < PROFILE_LIMITS.categories) {
      control.setValue([...current, code]);
    } else {
      return;
    }
    control.markAsDirty();
    control.markAsTouched();
  }

  /** `@beatbazaar` → `beatbazaar` as soon as the field is left. */
  protected tidyInstagram(): void {
    const control = this.form.controls.instagram;
    const tidy = stripAt(control.value);
    if (tidy !== control.value) {
      control.setValue(tidy);
    }
  }

  protected focusField(id: string): void {
    this.host.nativeElement.querySelector<HTMLElement>(`#${id}`)?.focus();
  }

  // ---- Actions ----

  protected save(): void {
    if (!this.profile.hasValue() || this.runner.busy() !== null) {
      return;
    }
    this.tried.set(true);
    this.savePending.set(false);
    this.otherProblems.set([]);
    this.runner.clear();
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.focusAfterRender('[aria-invalid="true"], [data-invalid="true"]');
      return;
    }
    const request = toRequest(this.form.getRawValue(), this.profile.value().version);
    this.runner.run(
      'save',
      this.studio.saveProfile(request),
      (saved) => {
        this.profile.set(saved);
        this.notices.show({ tone: 'success', key: 'studioProfile.savedNotice' });
      },
      (error) => {
        if (isEndpointPending(error)) {
          this.runner.clear();
          this.savePending.set(true);
          this.focusAfterRender('#sp-save-pending');
          return;
        }
        if (!STALE_CODES.has(error.code)) {
          const fields = listFieldErrors(error.fields);
          applyServerErrors(this.form, fields);
          this.otherProblems.set(Object.entries(fields).filter(([path]) => !this.form.get(path)).map(([, message]) => message));
        }
        this.focusAfterRender('#sp-save-error');
      },
    );
  }

  /** Back to what the server has. */
  protected discard(): void {
    if (!this.profile.hasValue()) {
      return;
    }
    this.fill(this.profile.value());
    this.runner.clear();
    this.savePending.set(false);
    this.otherProblems.set([]);
    this.discarded.set(true);
    // The button that was pressed is now disabled; carry on from the status line.
    this.focusAfterRender('#sp-save-status');
  }

  /** After a "changed somewhere else" error: load the latest version (local edits are dropped). */
  protected reloadProfile(): void {
    this.runner.clear();
    this.otherProblems.set([]);
    this.profile.reload();
    this.focusAfterRender('#sp-save-status');
  }

  protected warnBeforeLeaving(event: Event): void {
    if (this.changed()) {
      event.preventDefault();
    }
  }

  private fill(p: VendorProfileForm): void {
    const values = valuesOf(p);
    this.previousPrimary = values.primaryCategory;
    this.form.reset(values);
    this.loaded.set(values);
    this.values.set(this.form.getRawValue());
    this.tried.set(false);
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}

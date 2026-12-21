import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink, UrlTree } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { finalize, of, throwError } from 'rxjs';
import {
  CUSTOM_EVENT_TYPE,
  EVENT_GROUPS,
  EventCategory,
  EventGroup,
  EventOverview,
  EventRequest,
  PlannedEvent,
} from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { CatalogApi, EventApi } from '../../core/api/eventora-api';
import { CITY_SUGGESTIONS } from '../../core/cities';
import { addYears, indiaToday, isIsoDate, minutesOf, toHm } from '../../core/format/dates';
import { TranslatedTitleStrategy } from '../../core/i18n/translated-title.strategy';
import { NoticeService } from '../../core/notice/notice.service';
import { notBlank, twoDecimals, wholeNumber } from '../../shared/forms/validators';
import { EmptyState, ErrorState, FormAlert } from '../../shared/ui/status-blocks';
import { safeReturnUrl } from '../auth/auth-shell';
import { DashboardHeading } from '../dashboard/dashboard-heading';

/** Events can be planned up to three years ahead (same limit as the API). */
export const EVENT_YEARS_AHEAD = 3;
export const GUESTS_MAX = 100_000;
export const EVENT_BUDGET_MAX = 100_000_000;

type Field =
  | 'title'
  | 'eventType'
  | 'customCategoryName'
  | 'description'
  | 'eventDate'
  | 'startTime'
  | 'endTime'
  | 'city'
  | 'venueAddress'
  | 'guestCount'
  | 'totalBudget';

interface TypeGroup {
  group: EventGroup;
  categories: EventCategory[];
}

/**
 * Create an event (`/app/events/new`) or change one (`/app/events/:id/edit`).
 *
 * - `?type=birthday` picks the event type; `?returnUrl=/vendors/x/book` comes back there after
 *   creating, with `event=<id>` added, so a booking request can carry on.
 * - While an event has open booking requests its date and times are locked (the API refuses the
 *   change), and viewers or closed events see the details read-only.
 */
@Component({
  selector: 'ev-event-form-page',
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe, LucideDynamicIcon, EmptyState, ErrorState, FormAlert, DashboardHeading],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './event-form.page.html',
})
export class EventFormPage {
  private readonly events = inject(EventApi);
  private readonly catalog = inject(CatalogApi);
  private readonly router = inject(Router);
  private readonly notices = inject(NoticeService);
  private readonly titles = inject(TranslatedTitleStrategy);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** Route parameter: set when editing. */
  readonly id = input<string>();
  /** Query parameters. */
  readonly type = input<string>();
  readonly returnUrl = input<string>();

  protected readonly cities = CITY_SUGGESTIONS;
  protected readonly today = indiaToday();
  protected readonly maxDate = addYears(this.today, EVENT_YEARS_AHEAD);
  protected readonly guestsMax = GUESTS_MAX;
  protected readonly budgetMax = EVENT_BUDGET_MAX;

  protected readonly eventId = computed(() => {
    const n = Number(this.id());
    return this.id() !== undefined && Number.isSafeInteger(n) && n > 0 ? n : null;
  });
  protected readonly editing = computed(() => this.id() !== undefined);

  protected readonly categories = rxResource({ stream: () => this.catalog.eventCategories() });
  protected readonly overview = rxResource({
    params: () => ({ id: this.eventId(), editing: this.editing() }),
    stream: ({ params }) => {
      if (!params.editing) {
        return of(null);
      }
      if (params.id === null) {
        return throwError(() => new ApiError(404, 'NOT_FOUND', 'Event not found.'));
      }
      return this.events.overview(params.id);
    },
  });

  protected readonly loadError = computed<ApiError | null>(() => {
    const err = this.categories.error() ?? this.overview.error();
    return err ? toApiError(err) : null;
  });
  protected readonly ready = computed(() => this.categories.hasValue() && this.overview.hasValue());

  protected readonly typeGroups = computed<TypeGroup[]>(() => {
    const all = this.categories.hasValue() ? this.categories.value() : [];
    return EVENT_GROUPS.map((group) => ({ group, categories: all.filter((c) => c.group === group) })).filter(
      (g) => g.categories.length > 0,
    );
  });

  protected readonly current = computed<EventOverview | null>(() =>
    this.overview.hasValue() ? this.overview.value() : null,
  );
  /** Viewers, and events that are no longer being planned, can't be changed. */
  protected readonly readOnly = computed(() => {
    const o = this.current();
    return o !== null && (o.event.myRole === 'VIEWER' || o.event.status !== 'PLANNING');
  });
  /** Open requests hold the vendor's time, so the date and times can't move. */
  protected readonly whenLocked = computed(() => (this.current()?.openBookings ?? 0) > 0);
  protected readonly totalBookings = computed(() =>
    Object.values(this.current()?.bookingsByStatus ?? {}).reduce((sum, n) => sum + (n ?? 0), 0),
  );
  protected readonly canDelete = computed(() => {
    const o = this.current();
    return o !== null && o.event.myRole === 'OWNER' && this.totalBookings() === 0;
  });

  protected readonly form = this.fb.group({
    title: ['', [Validators.required, notBlank, Validators.maxLength(120)]],
    eventType: ['', [Validators.required]],
    customCategoryName: ['', [Validators.maxLength(80), (c: AbstractControl<string>) => this.customNameCheck(c)]],
    description: ['', [Validators.maxLength(2000)]],
    eventDate: ['', [Validators.required, (c: AbstractControl<string>) => this.dateCheck(c)]],
    startTime: ['', [(c: AbstractControl<string>) => this.startTimeCheck(c)]],
    endTime: ['', [(c: AbstractControl<string>) => this.endTimeCheck(c)]],
    city: ['', [Validators.required, notBlank, Validators.maxLength(80)]],
    venueAddress: ['', [Validators.maxLength(300)]],
    guestCount: this.fb.control<number | null>(null, [Validators.min(1), Validators.max(GUESTS_MAX), wholeNumber]),
    totalBudget: this.fb.control<number | null>(null, [
      Validators.min(0),
      Validators.max(EVENT_BUDGET_MAX),
      twoDecimals,
    ]),
  });

  protected readonly isCustom = signal(false);
  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  protected readonly saveError = signal<ApiError | null>(null);
  protected readonly confirmingDelete = signal(false);
  protected readonly deleting = signal(false);
  protected readonly deleteError = signal<ApiError | null>(null);
  private readonly alert = viewChild<ElementRef<HTMLElement>>('alert');

  constructor() {
    const c = this.form.controls;
    c.eventType.valueChanges.pipe(takeUntilDestroyed()).subscribe((type) => {
      this.isCustom.set(type === CUSTOM_EVENT_TYPE);
      c.customCategoryName.updateValueAndValidity();
    });
    // The end time is checked against the start time.
    c.startTime.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => c.endTime.updateValueAndValidity());
    c.endTime.valueChanges.pipe(takeUntilDestroyed()).subscribe(() =>
      c.startTime.updateValueAndValidity({ emitEvent: false }),
    );

    // Fill the form once the event (or, for a new event, the categories) has loaded.
    effect(() => {
      if (!this.ready()) {
        return;
      }
      const o = this.current();
      const categories = this.categories.value()!;
      untracked(() => (o ? this.fill(o.event) : this.prefill(categories)));
    });
    effect(() => {
      const o = this.current();
      untracked(() => this.applyLocks());
      this.titles.setPageTitle(o ? o.event.title : null);
    });
  }

  protected showError(name: Field): boolean {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || this.submitted());
  }

  protected errorKey(name: Field): { key: string; params?: Record<string, unknown> } | null {
    const errors = this.form.controls[name].errors;
    if (!errors) {
      return null;
    }
    if (errors['server']) {
      return { key: 'validation.server', params: { fallback: errors['server'] } };
    }
    if (errors['required']) {
      return { key: `validation.event.${name}Required` };
    }
    if (errors['maxlength']) {
      return { key: 'validation.maxLength', params: { max: errors['maxlength'].requiredLength } };
    }
    if (errors['min']) {
      return { key: 'validation.min', params: { min: errors['min'].min } };
    }
    if (errors['max']) {
      return { key: 'validation.max', params: { max: errors['max'].max } };
    }
    if (errors['integer']) {
      return { key: 'validation.wholeNumber' };
    }
    if (errors['decimals']) {
      return { key: 'validation.twoDecimals' };
    }
    if (errors['pastDate']) {
      return { key: 'validation.event.pastDate' };
    }
    if (errors['tooFar']) {
      return { key: 'validation.event.tooFar', params: { years: EVENT_YEARS_AHEAD } };
    }
    if (errors['startNeeded']) {
      return { key: 'validation.event.startNeeded' };
    }
    if (errors['endBeforeStart']) {
      return { key: 'validation.event.endBeforeStart' };
    }
    return { key: 'validation.invalid' };
  }

  protected save(): void {
    if (this.readOnly()) {
      return;
    }
    this.submitted.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.host.nativeElement.querySelector<HTMLElement>('input.ng-invalid, select.ng-invalid, textarea.ng-invalid')?.focus();
      return;
    }
    if (this.saving()) {
      return;
    }
    const request = this.toRequest();
    const id = this.eventId();
    const call = id === null ? this.events.create(request) : this.events.update(id, request);

    this.saving.set(true);
    this.saveError.set(null);
    call.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (event) => {
        this.form.markAsPristine();
        this.notices.show({
          tone: 'success',
          key: id === null ? 'events.form.created' : 'events.form.updated',
          params: { title: event.title },
        });
        const back = id === null ? safeReturnUrl(this.returnUrl()) : null;
        if (back) {
          const tree = this.router.parseUrl(back);
          tree.queryParams = { ...tree.queryParams, event: String(event.id) };
          void this.router.navigateByUrl(tree);
        } else {
          void this.router.navigate(['/app/events', event.id]);
        }
      },
      error: (err: unknown) => {
        const error = toApiError(err);
        this.saveError.set(error);
        for (const [field, message] of Object.entries(error.fields)) {
          const control = this.form.get(field);
          if (control) {
            control.setErrors({ server: message });
            control.markAsTouched();
          }
        }
        this.focusAlert();
      },
    });
  }

  protected askDelete(): void {
    this.deleteError.set(null);
    this.confirmingDelete.set(true);
  }

  protected deleteEvent(): void {
    const o = this.current();
    if (!o || this.deleting()) {
      return;
    }
    this.deleting.set(true);
    this.deleteError.set(null);
    this.events
      .delete(o.event.id)
      .pipe(finalize(() => this.deleting.set(false)))
      .subscribe({
        next: () => {
          this.notices.show({ tone: 'success', key: 'events.form.deleted', params: { title: o.event.title } });
          void this.router.navigate(['/app/events']);
        },
        error: (err: unknown) => this.deleteError.set(toApiError(err)),
      });
  }

  /**
   * Where "Cancel" goes: the event, or back to the list (or the page that sent us here). A return
   * address is parsed into a UrlTree so its query string (e.g. `?package=12`) survives routerLink.
   */
  protected readonly cancelLink = computed<string | UrlTree>(() => {
    const id = this.eventId();
    if (id !== null) {
      return `/app/events/${id}`;
    }
    const back = safeReturnUrl(this.returnUrl());
    return back ? this.router.parseUrl(back) : '/app/events';
  });

  private toRequest(): EventRequest {
    const v = this.form.getRawValue();
    const text = (s: string) => (s.trim() === '' ? null : s.trim());
    return {
      title: v.title.trim(),
      eventType: v.eventType,
      customCategoryName: v.eventType === CUSTOM_EVENT_TYPE ? text(v.customCategoryName) : null,
      description: text(v.description),
      eventDate: v.eventDate,
      startTime: v.startTime || null,
      endTime: v.startTime && v.endTime ? v.endTime : null,
      city: v.city.trim(),
      venueAddress: text(v.venueAddress),
      guestCount: v.guestCount,
      totalBudget: v.totalBudget,
    };
  }

  private fill(e: PlannedEvent): void {
    this.form.reset(
      {
        title: e.title,
        eventType: e.eventType.code,
        customCategoryName: e.customCategoryName ?? '',
        description: e.description ?? '',
        eventDate: e.eventDate,
        startTime: toHm(e.startTime) ?? '',
        endTime: toHm(e.endTime) ?? '',
        city: e.city,
        venueAddress: e.venueAddress ?? '',
        guestCount: e.guestCount,
        totalBudget: e.totalBudget,
      },
      { emitEvent: false },
    );
    this.isCustom.set(e.eventType.code === CUSTOM_EVENT_TYPE);
    this.form.updateValueAndValidity();
    this.applyLocks();
  }

  /** A new event: the type from `?type=` when it is a real one. */
  private prefill(categories: EventCategory[]): void {
    const type = this.type();
    if (type && categories.some((c) => c.code === type) && this.form.controls.eventType.pristine) {
      this.form.controls.eventType.setValue(type);
    }
  }

  private applyLocks(): void {
    const c = this.form.controls;
    if (this.readOnly()) {
      this.form.disable({ emitEvent: false });
      return;
    }
    this.form.enable({ emitEvent: false });
    if (this.whenLocked()) {
      c.eventDate.disable({ emitEvent: false });
      c.startTime.disable({ emitEvent: false });
      c.endTime.disable({ emitEvent: false });
    }
  }

  private customNameCheck(control: AbstractControl<string>): ValidationErrors | null {
    const custom = control.parent?.get('eventType')?.value === CUSTOM_EVENT_TYPE;
    return custom && (control.value ?? '').trim() === '' ? { required: true } : null;
  }

  /** Past and too-distant dates are refused, but an existing event's unchanged date is left alone. */
  private dateCheck(control: AbstractControl<string>): ValidationErrors | null {
    const value = control.value;
    if (!value) {
      return null;
    }
    if (!isIsoDate(value)) {
      return { invalid: true };
    }
    if (this.current()?.event.eventDate === value) {
      return null;
    }
    if (value < this.today) {
      return { pastDate: true };
    }
    return value > this.maxDate ? { tooFar: true } : null;
  }

  private startTimeCheck(control: AbstractControl<string>): ValidationErrors | null {
    const end = control.parent?.get('endTime')?.value;
    if (!control.value) {
      return end ? { startNeeded: true } : null;
    }
    return minutesOf(control.value) === null ? { invalid: true } : null;
  }

  private endTimeCheck(control: AbstractControl<string>): ValidationErrors | null {
    if (!control.value) {
      return null;
    }
    const end = minutesOf(control.value);
    const start = minutesOf(control.parent?.get('startTime')?.value);
    if (end === null) {
      return { invalid: true };
    }
    return start !== null && end <= start ? { endBeforeStart: true } : null;
  }

  private focusAlert(): void {
    afterNextRender(() => this.alert()?.nativeElement.focus(), { injector: this.injector });
  }
}

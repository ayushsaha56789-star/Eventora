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
import { Router, RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { finalize, map, of } from 'rxjs';
import { BusyDay, CreateBookingRequest, PlannedEvent, VendorDetail, VendorPackage } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { BookingApi, EventApi, VendorApi } from '../../core/api/eventora-api';
import { indiaToday, minutesOf, toHm } from '../../core/format/dates';
import { estimatePackage } from '../../core/format/estimate';
import { guestsKey } from '../../core/format/guests';
import { TranslatedTitleStrategy } from '../../core/i18n/translated-title.strategy';
import { NoticeService } from '../../core/notice/notice.service';
import { FieldMessage, applyServerErrors, describeErrors, wholeNumber } from '../../shared/forms/validators';
import { EvDatePipe, EvTimePipe } from '../../shared/pipes/date-time.pipes';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { PricePipe } from '../../shared/pipes/price.pipe';
import { AvailabilityCalendar } from '../../shared/ui/availability-calendar';
import { DemoBadge } from '../../shared/ui/demo-badge';
import { EmptyState, ErrorState, FormAlert } from '../../shared/ui/status-blocks';
import { GUESTS_MAX } from '../events/event-form.page';

export const REQUEST_NOTE_MAX = 1000;

/** Codes after which the list of events (or the vendor) is out of date and is loaded again. */
const RELOAD_EVENTS = new Set(['EVENT_CLOSED', 'EVENT_IN_PAST', 'EVENT_READ_ONLY', 'NOT_FOUND']);
const RELOAD_DAY = new Set(['VENDOR_UNAVAILABLE', 'BOOKING_CONFLICT']);

type Field = 'eventId' | 'packageId' | 'startTime' | 'endTime' | 'guestCount' | 'note';
type Timing = 'event' | 'custom';

interface PackageOption {
  serviceTitle: string;
  packages: VendorPackage[];
}

/**
 * Ask a vendor for a booking (`/vendors/:slug/book?package=12&event=3`).
 *
 * The customer picks one of their events that is still being planned, and either a package (the
 * request carries an estimate worked out from its price) or no package (the vendor replies with a
 * quotation). Times default to the event's own. Nothing is booked until the vendor accepts and the
 * customer confirms; the page says so rather than promising a slot.
 */
@Component({
  selector: 'ev-booking-request-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    EvDatePipe,
    EvTimePipe,
    MoneyPipe,
    PricePipe,
    AvailabilityCalendar,
    DemoBadge,
    EmptyState,
    ErrorState,
    FormAlert,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './booking-request.page.html',
})
export class BookingRequestPage {
  private readonly vendors = inject(VendorApi);
  private readonly events = inject(EventApi);
  private readonly bookings = inject(BookingApi);
  private readonly router = inject(Router);
  private readonly notices = inject(NoticeService);
  private readonly titles = inject(TranslatedTitleStrategy);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** Path parameter. */
  readonly slug = input.required<string>();
  /** Query parameters: a package to start with, and an event (set after creating one). */
  readonly package = input<string>();
  readonly event = input<string>();

  protected readonly noteMax = REQUEST_NOTE_MAX;
  protected readonly guestsMax = GUESTS_MAX;
  protected readonly guestsKey = guestsKey;
  private readonly today = indiaToday();

  protected readonly vendor = rxResource({
    params: () => this.slug(),
    stream: ({ params }) => this.vendors.detail(params),
  });
  protected readonly myEvents = rxResource({ stream: () => this.events.list() });

  protected readonly loadError = computed<ApiError | null>(() => {
    const err = this.vendor.error() ?? this.myEvents.error();
    return err ? toApiError(err) : null;
  });
  protected readonly vendorMissing = computed(() => {
    const code = this.vendor.error() ? toApiError(this.vendor.error()).code : null;
    return code === 'NOT_FOUND' || code === 'VALIDATION_FAILED';
  });
  protected readonly ready = computed(() => this.vendor.hasValue() && this.myEvents.hasValue());

  protected readonly data = computed<VendorDetail | null>(() => (this.vendor.hasValue() ? this.vendor.value() : null));

  /** Events the customer can book for: still being planned, not in the past, and not view-only. */
  protected readonly bookable = computed<PlannedEvent[]>(() => {
    const list = this.myEvents.hasValue() ? this.myEvents.value() : [];
    return list
      .filter((e) => e.status === 'PLANNING' && e.myRole !== 'VIEWER' && e.eventDate >= this.today)
      .sort((a, b) => a.eventDate.localeCompare(b.eventDate) || a.id - b.id);
  });
  /** How many of the customer's events can't be used, to explain why they are missing. */
  protected readonly hiddenEvents = computed(() => {
    const all = this.myEvents.hasValue() ? this.myEvents.value().length : 0;
    return all - this.bookable().length;
  });

  protected readonly packageGroups = computed<PackageOption[]>(() =>
    (this.data()?.services ?? [])
      .filter((s) => s.packages.length > 0)
      .map((s) => ({ serviceTitle: s.title, packages: s.packages })),
  );
  private readonly allPackages = computed(() => this.packageGroups().flatMap((g) => g.packages));

  protected readonly form = this.fb.group({
    eventId: this.fb.control<number | null>(null, [Validators.required]),
    packageId: this.fb.control<number | null>(null),
    timing: this.fb.control<Timing>('event'),
    startTime: ['', [(c: AbstractControl<string>) => this.startTimeCheck(c)]],
    endTime: ['', [(c: AbstractControl<string>) => this.endTimeCheck(c)]],
    guestCount: this.fb.control<number | null>(null, [
      Validators.min(1),
      Validators.max(GUESTS_MAX),
      wholeNumber,
      (c: AbstractControl<number | null>) => this.guestsCheck(c),
    ]),
    note: ['', [Validators.maxLength(REQUEST_NOTE_MAX)]],
  });
  /** The form's value as a signal, for the estimate and the summary. */
  private readonly value = signal(this.form.getRawValue());

  protected readonly selectedEvent = computed<PlannedEvent | null>(() => {
    const id = this.value().eventId;
    return this.bookable().find((e) => e.id === id) ?? null;
  });
  protected readonly selectedPackage = computed<VendorPackage | null>(() => {
    const id = this.value().packageId;
    return this.allPackages().find((p) => p.id === id) ?? null;
  });
  protected readonly custom = computed(() => this.value().timing === 'custom');

  /** The times the request will use: the customer's own, or the event's. */
  protected readonly times = computed(() => {
    const v = this.value();
    const e = this.selectedEvent();
    if (v.timing === 'custom') {
      return { start: v.startTime || null, end: v.startTime && v.endTime ? v.endTime : null };
    }
    return { start: toHm(e?.startTime), end: toHm(e?.endTime) };
  });
  /** The guest count the request will use: the one entered, or the event's. */
  protected readonly guests = computed(() => this.value().guestCount ?? this.selectedEvent()?.guestCount ?? null);

  /** A preview of the backend's estimate; null for a quotation request or when it can't be worked out. */
  protected readonly estimate = computed(() => {
    const pkg = this.selectedPackage();
    if (!pkg) {
      return null;
    }
    const t = this.times();
    return estimatePackage({
      price: pkg.price,
      priceUnit: pkg.priceUnit,
      guests: this.guests(),
      startTime: t.start,
      endTime: t.end,
    });
  });
  /** Why there is no estimate for the chosen package, if there isn't one. */
  protected readonly estimateMissingKey = computed(() => {
    const pkg = this.selectedPackage();
    if (!pkg || this.estimate() !== null) {
      return null;
    }
    return pkg.priceUnit === 'PER_GUEST' ? 'bookings.request.estimateNeedsGuests' : 'bookings.request.estimateNeedsTimes';
  });

  /** The vendor's busy slots on the event's date (blocked, or other confirmed bookings). */
  protected readonly day = rxResource({
    params: () => ({ slug: this.slug(), date: this.selectedEvent()?.eventDate ?? null }),
    stream: ({ params }) =>
      params.date === null
        ? of(null)
        : this.vendors
            .availability(params.slug, params.date, params.date)
            .pipe(map((a): BusyDay | null => a.days.find((d) => d.date === params.date) ?? null)),
  });
  protected readonly busyDay = computed<BusyDay | null>(() => (this.day.hasValue() ? this.day.value() : null));
  protected readonly dayBlocked = computed(() => this.busyDay()?.blocked ?? false);
  /**
   * A confirmed booking on that day overlaps the chosen times. The API refuses these
   * (BOOKING_CONFLICT) with the same slot rules, so sending is blocked here too.
   */
  protected readonly overlaps = computed(() => {
    const day = this.busyDay();
    if (!day || day.booked.length === 0) {
      return false;
    }
    const t = this.times();
    const start = t.start ? minutesOf(t.start)! : 0;
    const end = t.start ? (t.end ? minutesOf(t.end)! : 24 * 60) : 24 * 60;
    return day.booked.some((slot) => {
      if (slot.allDay || !slot.startTime) {
        return true;
      }
      const s = minutesOf(slot.startTime)!;
      const e = slot.endTime ? minutesOf(slot.endTime)! : 24 * 60;
      return s < end && start < e;
    });
  });

  /** Where "create an event" comes back to, with the chosen package kept. */
  protected readonly newEventLink = computed(() => {
    const pkg = this.value().packageId;
    const back = `/vendors/${encodeURIComponent(this.slug())}/book${pkg !== null ? `?package=${pkg}` : ''}`;
    return { returnUrl: back };
  });

  protected readonly sending = signal(false);
  protected readonly submitted = signal(false);
  protected readonly sendError = signal<ApiError | null>(null);
  private readonly alert = viewChild<ElementRef<HTMLElement>>('alert');
  private prefilled = false;

  constructor() {
    const c = this.form.controls;
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.value.set(this.form.getRawValue()));
    c.startTime.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => c.endTime.updateValueAndValidity());
    c.endTime.valueChanges.pipe(takeUntilDestroyed()).subscribe(() =>
      c.startTime.updateValueAndValidity({ emitEvent: false }),
    );
    // Guest limits depend on the package; the time checks only apply to custom times.
    c.packageId.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => c.guestCount.updateValueAndValidity());
    c.eventId.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => c.guestCount.updateValueAndValidity());
    c.timing.valueChanges.pipe(takeUntilDestroyed()).subscribe((timing) => {
      if (timing === 'custom' && c.startTime.value === '' && c.endTime.value === '') {
        // Start from the event's times so the customer only changes what differs.
        const e = this.selectedEvent();
        c.startTime.setValue(toHm(e?.startTime) ?? '', { emitEvent: false });
        c.endTime.setValue(toHm(e?.endTime) ?? '', { emitEvent: false });
      }
      c.startTime.updateValueAndValidity();
      c.endTime.updateValueAndValidity();
    });

    effect(() => {
      if (!this.ready()) {
        return;
      }
      untracked(() => this.prefill());
    });
    effect(() => {
      const v = this.data();
      this.titles.setPageTitle(v ? v.businessName : null);
    });
  }

  protected showError(name: Field): boolean {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || this.submitted());
  }

  protected errorFor(name: Field): FieldMessage | null {
    const pkg = this.selectedPackage();
    return describeErrors(this.form.controls[name].errors, `validation.booking.${name}Required`, {
      startNeeded: { key: 'validation.event.startNeeded' },
      endBeforeStart: { key: 'validation.event.endBeforeStart' },
      guestsNeeded: { key: 'validation.booking.guestsNeeded' },
      guestsBelow: { key: 'validation.booking.guestsBelow', params: { min: pkg?.minGuests } },
      guestsAbove: { key: 'validation.booking.guestsAbove', params: { max: pkg?.maxGuests } },
    });
  }

  protected reload(): void {
    this.sendError.set(null);
    if (this.vendor.error()) {
      this.vendor.reload();
    }
    if (this.myEvents.error()) {
      this.myEvents.reload();
    }
  }

  protected send(): void {
    this.submitted.set(true);
    this.sendError.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.host.nativeElement.querySelector<HTMLElement>('input.ng-invalid, select.ng-invalid, textarea.ng-invalid')?.focus();
      return;
    }
    if (this.sending() || this.dayBlocked() || this.overlaps()) {
      return;
    }
    const request = this.toRequest();
    if (!request) {
      return;
    }
    this.sending.set(true);
    this.bookings
      .create(request)
      .pipe(finalize(() => this.sending.set(false)))
      .subscribe({
        next: (detail) => {
          this.form.markAsPristine();
          this.notices.show({
            tone: 'success',
            key: 'bookings.request.sentNotice',
            params: { ref: detail.booking.bookingRef, vendor: detail.booking.vendor.businessName },
          });
          void this.router.navigate(['/app/bookings', detail.booking.id]);
        },
        error: (err: unknown) => {
          const error = toApiError(err);
          this.sendError.set(error);
          applyServerErrors(this.form, error.fields);
          if (RELOAD_EVENTS.has(error.code)) {
            this.myEvents.reload();
            this.vendor.reload();
          }
          if (RELOAD_DAY.has(error.code)) {
            this.day.reload();
          }
          this.focusAlert();
        },
      });
  }

  /** Server messages for fields the page doesn't show (event times are used as they are). */
  protected readonly hiddenFieldMessages = computed(() => {
    const err = this.sendError();
    if (!err || this.custom()) {
      return [];
    }
    return ['startTime', 'endTime'].map((f) => err.fields[f]).filter((m): m is string => !!m);
  });

  private toRequest(): CreateBookingRequest | null {
    const v = this.form.getRawValue();
    if (v.eventId === null) {
      return null;
    }
    const note = v.note.trim();
    const custom = v.timing === 'custom';
    return {
      eventId: v.eventId,
      vendorSlug: this.slug(),
      packageId: v.packageId,
      startTime: custom && v.startTime ? v.startTime : null,
      endTime: custom && v.startTime && v.endTime ? v.endTime : null,
      guestCount: v.guestCount,
      note: note === '' ? null : note,
    };
  }

  /** `?event=` and `?package=` when they are valid, or the only event there is. */
  private prefill(): void {
    if (this.prefilled) {
      return;
    }
    this.prefilled = true;
    const c = this.form.controls;
    const events = this.bookable();
    const wanted = Number(this.event());
    const event = events.find((e) => e.id === wanted) ?? (events.length === 1 ? events[0] : null);
    if (event) {
      c.eventId.setValue(event.id);
    }
    const pkgId = Number(this.package());
    if (this.allPackages().some((p) => p.id === pkgId)) {
      c.packageId.setValue(pkgId);
    }
  }

  private startTimeCheck(control: AbstractControl<string>): ValidationErrors | null {
    const parent = control.parent;
    if (!parent || parent.get('timing')?.value !== 'custom') {
      return null;
    }
    return control.value === '' ? { startNeeded: true } : null;
  }

  private endTimeCheck(control: AbstractControl<string>): ValidationErrors | null {
    const parent = control.parent;
    if (!parent || parent.get('timing')?.value !== 'custom' || !control.value) {
      return null;
    }
    const start = minutesOf(parent.get('startTime')?.value);
    const end = minutesOf(control.value);
    return start !== null && end !== null && end <= start ? { endBeforeStart: true } : null;
  }

  /** The package's guest limits, checked against the count entered or the event's. */
  private guestsCheck(control: AbstractControl<number | null>): ValidationErrors | null {
    const parent = control.parent;
    if (!parent) {
      return null;
    }
    const pkg = this.allPackages().find((p) => p.id === parent.get('packageId')?.value);
    if (!pkg) {
      return null;
    }
    const event = this.bookable().find((e) => e.id === parent.get('eventId')?.value);
    const guests = control.value ?? event?.guestCount ?? null;
    if (guests === null) {
      return pkg.priceUnit === 'PER_GUEST' ? { guestsNeeded: true } : null;
    }
    if (pkg.minGuests !== null && guests < pkg.minGuests) {
      return { guestsBelow: true };
    }
    if (pkg.maxGuests !== null && guests > pkg.maxGuests) {
      return { guestsAbove: true };
    }
    return null;
  }

  private focusAlert(): void {
    afterNextRender(
      () => {
        const invalid = this.host.nativeElement.querySelector<HTMLElement>(
          'input.ng-invalid, select.ng-invalid, textarea.ng-invalid',
        );
        (invalid ?? this.alert()?.nativeElement)?.focus();
      },
      { injector: this.injector },
    );
  }
}

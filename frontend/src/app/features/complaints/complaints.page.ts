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
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { Booking, Party } from '../../core/api/api.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { ComplaintsApi } from '../../core/api/complaints-api';
import {
  COMPLAINTS_PAGE_SIZE,
  COMPLAINT_DESCRIPTION_MAX,
  COMPLAINT_DESCRIPTION_MIN,
  COMPLAINT_SUBJECT_MAX,
} from '../../core/api/complaints.models';
import { BookingApi } from '../../core/api/eventora-api';
import { NoticeService } from '../../core/notice/notice.service';
import { FieldMessage, applyServerErrors, describeErrors } from '../../shared/forms/validators';
import { EvDatePipe, EvDateTimePipe } from '../../shared/pipes/date-time.pipes';
import { EmptyState, ErrorState } from '../../shared/ui/status-blocks';
import { COMPLAINT_TONES, AdminPager } from '../admin/admin-ui';
import { ActionErrorAlert, ActionRunner } from '../bookings/booking-action';
import { DashboardHeading } from '../dashboard/dashboard-heading';
import { parseWholeParam } from '../vendors/vendor-filters';

/** Bookings offered in the form's picker: the newest ones. */
export const COMPLAINT_BOOKING_CHOICES = 50;

/** Value of the picker's "not about one booking" choice. */
const NO_BOOKING = '';

/**
 * "Help & complaints" for customers (`/app/complaints`) and vendors (`/vendor/complaints`): raise a
 * complaint, optionally about one of their bookings, and follow what the admins did with it.
 * `?booking=<id>` (the link on a booking) opens the form with that booking chosen.
 */
@Component({
  selector: 'ev-complaints-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    EvDatePipe,
    EvDateTimePipe,
    EmptyState,
    ErrorState,
    DashboardHeading,
    AdminPager,
    ActionErrorAlert,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ev-dashboard-heading [title]="'complaints.title' | translate" [lead]="'complaints.lead' | translate">
      @if (!formOpen()) {
        <button type="button" class="btn btn-primary btn-sm" (click)="openForm()">
          <svg lucideIcon="flag" [size]="16"></svg>
          {{ 'complaints.raise' | translate }}
        </button>
      }
    </ev-dashboard-heading>

    @if (formOpen()) {
      <section class="mt-6 rounded-card border border-line bg-surface p-6" aria-labelledby="complaint-form-title">
        <h2 id="complaint-form-title" class="font-medium text-ink">{{ 'complaints.form.title' | translate }}</h2>
        <p class="mt-1 text-sm text-ink-soft">{{ 'complaints.form.lead' | translate }}</p>

        <form [formGroup]="form" (ngSubmit)="submit()" novalidate class="mt-5 flex flex-col gap-4">
          @if (runner.error(); as err) {
            <div tabindex="-1" class="outline-none" data-alert>
              @if (err.status === 404) {
                <p role="alert" class="rounded-control bg-danger-soft px-4 py-3 text-sm text-danger">
                  {{ 'complaints.form.notOnServer' | translate }}
                </p>
              } @else {
                <ev-action-error [error]="err" [showServerMessage]="true" />
              }
            </div>
          }

          <div>
            <label for="complaint-booking" class="field-label">{{ 'complaints.form.booking' | translate }}</label>
            <select id="complaint-booking" class="input" formControlName="booking" aria-describedby="complaint-booking-hint">
              <option [value]="noBooking">{{ 'complaints.form.noBooking' | translate }}</option>
              @for (b of bookingChoices(); track b.id) {
                <option [value]="'' + b.id">{{ bookingLabel(b) }} · {{ b.date | evDate }}</option>
              }
            </select>
            <p id="complaint-booking-hint" class="field-hint">
              @if (bookings.isLoading()) {
                {{ 'complaints.form.loadingBookings' | translate }}
              } @else if (bookings.error()) {
                {{ 'complaints.form.bookingsFailed' | translate }}
              } @else {
                {{ 'complaints.form.bookingHint' | translate }}
              }
            </p>
          </div>

          @let subjectMsg = message(form.controls.subject, 'complaints.form.subjectRequired');
          <div>
            <label for="complaint-subject" class="field-label">{{ 'complaints.form.subject' | translate }}</label>
            <input
              id="complaint-subject"
              class="input"
              formControlName="subject"
              [attr.maxlength]="subjectMax"
              autocomplete="off"
              [attr.aria-invalid]="!!subjectMsg"
              [attr.aria-describedby]="subjectMsg ? 'complaint-subject-error' : null"
            />
            @if (subjectMsg) {
              <p id="complaint-subject-error" class="field-error">{{ subjectMsg.key | translate: subjectMsg.params }}</p>
            }
          </div>

          @let descriptionMsg = message(form.controls.description, 'complaints.form.descriptionRequired');
          <div>
            <label for="complaint-description" class="field-label">{{ 'complaints.form.description' | translate }}</label>
            <textarea
              id="complaint-description"
              class="input min-h-32"
              rows="5"
              formControlName="description"
              [attr.maxlength]="descriptionMax"
              [attr.aria-invalid]="!!descriptionMsg"
              [attr.aria-describedby]="descriptionMsg ? 'complaint-description-error' : 'complaint-description-hint'"
            ></textarea>
            @if (descriptionMsg) {
              <p id="complaint-description-error" class="field-error">{{ descriptionMsg.key | translate: descriptionMsg.params }}</p>
            } @else {
              <p id="complaint-description-hint" class="field-hint">{{ 'complaints.form.descriptionHint' | translate }}</p>
            }
          </div>

          <div class="flex flex-wrap gap-2">
            <button type="submit" class="btn btn-primary btn-sm" [disabled]="runner.busy() !== null">
              @if (runner.busy()) {
                <svg lucideIcon="loader-circle" [size]="16" class="animate-spin"></svg>
                {{ 'complaints.form.sending' | translate }}
              } @else {
                <svg lucideIcon="flag" [size]="16"></svg>
                {{ 'complaints.form.submit' | translate }}
              }
            </button>
            <button type="button" class="btn btn-ghost btn-sm" [disabled]="runner.busy() !== null" (click)="closeForm()">
              {{ 'common.cancel' | translate }}
            </button>
          </div>
        </form>
      </section>
    }

    <section class="mt-8" aria-labelledby="my-complaints-title">
      <h2 id="my-complaints-title" class="font-medium text-ink">{{ 'complaints.mine' | translate }}</h2>
      @if (loadError(); as err) {
        <div class="mt-4">
          @if (err.status === 404) {
            <div role="status" class="rounded-card border border-dashed border-line bg-surface/70 px-6 py-8 text-center">
              <p class="font-medium text-ink">{{ 'complaints.notOnServer.title' | translate }}</p>
              <p class="mx-auto mt-1 max-w-prose text-sm text-ink-soft">{{ 'complaints.notOnServer.body' | translate }}</p>
              <button type="button" class="btn btn-secondary btn-sm mt-4" (click)="complaints.reload()">
                <svg lucideIcon="refresh-cw" [size]="16"></svg>
                {{ 'admin.notOnServer.check' | translate }}
              </button>
            </div>
          } @else {
            <ev-error-state [error]="err" (retry)="complaints.reload()" />
          }
        </div>
      } @else if (complaints.hasValue()) {
        @let page = complaints.value();
        @if (page.items.length === 0) {
          <div class="mt-4">
            <ev-empty-state icon="flag" [heading]="'complaints.empty' | translate" [body]="'complaints.emptyBody' | translate" />
          </div>
        } @else {
          <ul class="mt-4 flex flex-col gap-4">
            @for (c of page.items; track c.id) {
              <li class="rounded-card border border-line bg-surface p-5">
                <p class="flex flex-wrap items-center gap-2">
                  <span class="font-medium text-ink">{{ c.subject }}</span>
                  <span class="badge" [class]="tones[c.status]">{{ 'complaints.status.' + c.status | translate }}</span>
                </p>
                <p class="mt-1 flex flex-wrap gap-x-3 text-sm text-ink-soft">
                  @if (c.bookingId !== null && c.bookingRef) {
                    <a [routerLink]="[bookingsBase(), c.bookingId]" class="font-medium text-brand-700 hover:underline">{{ c.bookingRef }}</a>
                  }
                  @if (c.otherPartyName) {
                    <span>{{ c.otherPartyName }}</span>
                  }
                  <span>{{ 'complaints.raisedOn' | translate: { when: (c.createdAt | evDateTime) } }}</span>
                </p>
                <p class="mt-3 whitespace-pre-line text-sm text-ink">{{ c.description }}</p>
                @if (c.resolution) {
                  <div class="mt-3 rounded-control bg-cream px-4 py-3 text-sm">
                    <p class="font-medium text-ink">{{ 'complaints.adminReply' | translate }}</p>
                    <p class="mt-1 whitespace-pre-line text-ink-soft">{{ c.resolution }}</p>
                  </div>
                } @else if (c.status === 'OPEN') {
                  <p class="mt-3 text-xs text-ink-mute">{{ 'complaints.waiting' | translate }}</p>
                }
              </li>
            }
          </ul>
          <ev-admin-pager [page]="pageNumber()" [totalPages]="page.totalPages" />
        }
      } @else {
        <div class="mt-4 flex flex-col gap-4" role="status" [attr.aria-label]="'admin.loading' | translate">
          <div class="skeleton h-28"></div>
          <div class="skeleton h-28"></div>
        </div>
      }
    </section>
  `,
})
export class ComplaintsPage {
  private readonly api = inject(ComplaintsApi);
  private readonly bookingApi = inject(BookingApi);
  private readonly notices = inject(NoticeService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** From the route's data. */
  readonly viewer = input<Party>('CUSTOMER');
  /** Query parameters. */
  readonly bookingParam = input<string | undefined>(undefined, { alias: 'booking' });
  readonly pageParam = input<string | undefined>(undefined, { alias: 'page' });

  protected readonly tones = COMPLAINT_TONES;
  protected readonly noBooking = NO_BOOKING;
  protected readonly subjectMax = COMPLAINT_SUBJECT_MAX;
  protected readonly descriptionMax = COMPLAINT_DESCRIPTION_MAX;
  protected readonly runner = new ActionRunner();
  protected readonly tried = signal(false);

  private readonly requestedBooking = computed(() => parseWholeParam(this.bookingParam(), 1, Number.MAX_SAFE_INTEGER));
  /** Opens by itself when a booking link brought the user here. */
  protected readonly formOpen = linkedSignal(() => this.requestedBooking() !== undefined);
  protected readonly pageNumber = computed(() => parseWholeParam(this.pageParam(), 1, 10_000) ?? 1);
  protected readonly bookingsBase = computed(() => (this.viewer() === 'VENDOR' ? '/vendor/bookings' : '/app/bookings'));

  protected readonly complaints = rxResource({
    params: () => ({ page: this.pageNumber() - 1 }),
    stream: ({ params }) => this.api.mine(params.page, COMPLAINTS_PAGE_SIZE),
  });
  protected readonly loadError = computed<ApiError | null>(() => {
    const err = this.complaints.error();
    return err ? toApiError(err) : null;
  });

  /** The user's newest bookings, loaded only while the form is open. */
  protected readonly bookings = rxResource({
    params: () => (this.formOpen() ? { size: COMPLAINT_BOOKING_CHOICES } : undefined),
    stream: ({ params }) => this.bookingApi.list({ page: 0, size: params.size }),
  });
  protected readonly bookingChoices = computed<Booking[]>(() => (this.bookings.hasValue() ? this.bookings.value().items : []));

  protected readonly form = this.fb.group({
    booking: [NO_BOOKING],
    subject: ['', [Validators.required, Validators.maxLength(COMPLAINT_SUBJECT_MAX), notBlank]],
    description: [
      '',
      [
        Validators.required,
        minTrimmed(COMPLAINT_DESCRIPTION_MIN),
        Validators.maxLength(COMPLAINT_DESCRIPTION_MAX),
        notBlank,
      ],
    ],
  });

  constructor() {
    // Choose the linked booking once it is among the options (a select shows only a listed value).
    effect(() => {
      const wanted = this.requestedBooking();
      if (wanted !== undefined && this.bookingChoices().some((b) => b.id === wanted)) {
        untracked(() => {
          const control = this.form.controls.booking;
          if (control.pristine) {
            control.setValue(String(wanted));
          }
        });
      }
    });
  }

  protected bookingLabel(b: Booking): string {
    const other = this.viewer() === 'VENDOR' ? b.customer.name : b.vendor.businessName;
    return `${b.bookingRef} · ${other}`;
  }

  protected message(control: AbstractControl, requiredKey: string): FieldMessage | null {
    if (!(control.invalid && (control.touched || this.tried()))) {
      return null;
    }
    return describeErrors(control.errors, requiredKey, {
      blank: { key: requiredKey },
      minlength: { key: 'complaints.form.descriptionShort', params: { min: COMPLAINT_DESCRIPTION_MIN } },
    });
  }

  protected openForm(): void {
    this.formOpen.set(true);
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('#complaint-booking')?.focus(), {
      injector: this.injector,
    });
  }

  protected closeForm(): void {
    this.runner.clear();
    this.tried.set(false);
    this.form.reset();
    this.formOpen.set(false);
  }

  protected submit(): void {
    this.tried.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.host.nativeElement.querySelector<HTMLElement>('input.ng-invalid, textarea.ng-invalid')?.focus();
      return;
    }
    const v = this.form.getRawValue();
    const request = {
      bookingId: v.booking === NO_BOOKING ? null : Number(v.booking),
      subject: v.subject.trim(),
      description: v.description.trim(),
    };
    this.runner.run(
      'raise',
      this.api.raise(request),
      () => {
        this.notices.show({ tone: 'success', key: 'complaints.raised' });
        this.closeForm();
        this.complaints.reload();
      },
      (error) => {
        applyServerErrors(this.form, error.fields);
        afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('[data-alert]')?.focus(), {
          injector: this.injector,
        });
      },
    );
  }
}

/** Only spaces counts as empty. */
function notBlank(control: AbstractControl<string>) {
  return control.value && control.value.trim().length === 0 ? { blank: true } : null;
}

/** At least `min` characters once trimmed (blank text is left to `required` and `notBlank`). */
function minTrimmed(min: number) {
  return (control: AbstractControl<string>) => {
    const length = control.value.trim().length;
    return length > 0 && length < min ? { minlength: { requiredLength: min, actualLength: length } } : null;
  };
}

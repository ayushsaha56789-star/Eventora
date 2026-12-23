import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { finalize, throwError } from 'rxjs';
import { PlannedEvent } from '../../core/api/api.models';
import { ApiError, isEndpointPending, toApiError } from '../../core/api/api-error';
import { GuestApi } from '../../core/api/planning-api';
import { INVITATION_TEMPLATES, Invitation, InvitationRequest, InvitationTemplate } from '../../core/api/planning.models';
import { indiaToday, isIsoDate } from '../../core/format/dates';
import { NoticeService } from '../../core/notice/notice.service';
import { FieldMessage, applyServerErrors, describeErrors, notBlank } from '../../shared/forms/validators';
import { EvDatePipe, EvDateTimePipe } from '../../shared/pipes/date-time.pipes';
import { PendingFeature } from '../../shared/ui/pending-feature';
import { EmptyState, ErrorState, FormAlert } from '../../shared/ui/status-blocks';
import { INVITATION_STYLES, InvitationCard, InvitationView } from './invitation-card';
import { PlanningHeader, parseEventId } from './planning-header';

type Field = 'title' | 'hostNames' | 'message' | 'venueText' | 'dressCode' | 'rsvpDeadline';

export const INVITATION_LIMITS = { title: 120, hostNames: 120, message: 1000, venueText: 300, dressCode: 120 } as const;

function dateCheck(control: AbstractControl<string>): ValidationErrors | null {
  return control.value === '' || isIsoDate(control.value) ? null : { date: true };
}

/** Members who can change an event's plans: owners and editors while it is not cancelled or completed. */
export function canEditPlans(e: PlannedEvent | null): boolean {
  return e !== null && e.myRole !== 'VIEWER' && e.status !== 'CANCELLED' && e.status !== 'COMPLETED';
}

/**
 * The invitation guests see on their RSVP page (`/app/events/:id/invitation`): a template, the
 * wording and when replies close. The preview is the same card guests get.
 */
@Component({
  selector: 'ev-invitation-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    EvDatePipe,
    EvDateTimePipe,
    EmptyState,
    ErrorState,
    FormAlert,
    PendingFeature,
    PlanningHeader,
    InvitationCard,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './invitation.page.html',
})
export class InvitationPage {
  private readonly guestsApi = inject(GuestApi);
  private readonly notices = inject(NoticeService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Route parameter. */
  readonly id = input<string>();

  protected readonly eventId = computed(() => parseEventId(this.id()));
  protected readonly templates = INVITATION_TEMPLATES;
  protected readonly styles = INVITATION_STYLES;
  protected readonly limits = INVITATION_LIMITS;
  protected readonly today = indiaToday();

  protected readonly invitation = rxResource({
    params: () => this.eventId(),
    stream: ({ params: id }) =>
      id === null ? throwError(() => new ApiError(404, 'NOT_FOUND', 'Event not found.')) : this.guestsApi.invitation(id),
  });
  /** The server has no invitation endpoint yet (a backend without Phase 4): say so, not "event not found". */
  protected readonly pending = computed(() => isEndpointPending(this.invitation.error() ? toApiError(this.invitation.error()) : null));
  protected readonly loadError = computed(() =>
    this.invitation.error() && !this.pending() ? toApiError(this.invitation.error()) : null,
  );
  protected readonly data = computed<Invitation | null>(() =>
    this.invitation.hasValue() ? this.invitation.value() : null,
  );

  protected readonly event = signal<PlannedEvent | null>(null);
  protected readonly canEdit = computed(() => canEditPlans(this.event()));

  protected readonly form = this.fb.group({
    templateCode: this.fb.control<InvitationTemplate>('classic'),
    title: ['', [Validators.required, notBlank, Validators.maxLength(INVITATION_LIMITS.title)]],
    hostNames: ['', Validators.maxLength(INVITATION_LIMITS.hostNames)],
    message: ['', Validators.maxLength(INVITATION_LIMITS.message)],
    venueText: ['', Validators.maxLength(INVITATION_LIMITS.venueText)],
    dressCode: ['', Validators.maxLength(INVITATION_LIMITS.dressCode)],
    rsvpDeadline: ['', [dateCheck, (c: AbstractControl<string>) => this.deadlineCheck(c)]],
    collectDietary: [true],
  });
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  protected readonly error = signal<ApiError | null>(null);

  /** The card guests would see with what is typed now. */
  protected readonly preview = computed<InvitationView>(() => {
    this.value();
    const v = this.form.getRawValue();
    const e = this.event();
    return {
      templateCode: v.templateCode,
      title: v.title.trim(),
      hostNames: v.hostNames.trim() || null,
      message: v.message.trim() || null,
      venueText: v.venueText.trim() || null,
      dressCode: v.dressCode.trim() || null,
      rsvpDeadline: isIsoDate(v.rsvpDeadline) ? v.rsvpDeadline : null,
      eventType: e ? (e.customCategoryName ?? e.eventType.name) : null,
      eventTypeCode: e && !e.customCategoryName ? e.eventType.code : null,
      date: e?.eventDate ?? null,
      startTime: e?.startTime ?? null,
      endTime: e?.endTime ?? null,
      city: e?.city ?? null,
      demo: e?.demo ?? false,
    };
  });
  /** A deadline before today closes replies as soon as it is saved; allowed, but worth saying. */
  protected readonly deadlinePassed = computed(() => {
    this.value();
    const d = this.form.controls.rsvpDeadline.value;
    return isIsoDate(d) && d < this.today;
  });
  protected readonly messageLength = computed(() => {
    this.value();
    return this.form.controls.message.value.length;
  });

  constructor() {
    // Fill the form from the server's invitation (saved, or suggested from the event).
    effect(() => {
      const inv = this.data();
      if (inv) {
        untracked(() => this.fill(inv));
      }
    });
    // Editing rights come with the event; the deadline check needs its date.
    effect(() => {
      const editable = this.canEdit();
      this.event();
      untracked(() => {
        if (editable) {
          this.form.enable({ emitEvent: false });
        } else {
          this.form.disable({ emitEvent: false });
        }
        this.form.controls.rsvpDeadline.updateValueAndValidity();
      });
    });
  }

  private deadlineCheck(c: AbstractControl<string>): ValidationErrors | null {
    const eventDate = this.event()?.eventDate;
    return eventDate && isIsoDate(c.value) && c.value > eventDate ? { afterEvent: true } : null;
  }

  private fill(inv: Invitation): void {
    this.submitted.set(false);
    this.form.reset({
      templateCode: inv.templateCode,
      title: inv.title,
      hostNames: inv.hostNames ?? '',
      message: inv.message ?? '',
      venueText: inv.venueText ?? '',
      dressCode: inv.dressCode ?? '',
      rsvpDeadline: inv.rsvpDeadline ?? '',
      collectDietary: inv.collectDietary,
    });
  }

  protected setEvent(e: PlannedEvent): void {
    this.event.set(e);
  }

  protected showError(name: Field): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || this.submitted());
  }

  protected message(name: Field): FieldMessage | null {
    return describeErrors(this.form.controls[name].errors, 'planning.invitation.titleRequired', {
      date: { key: 'planning.invalidDate' },
      afterEvent: { key: 'planning.invitation.deadlineAfterEvent' },
    });
  }

  protected reset(): void {
    const inv = this.data();
    if (inv) {
      this.fill(inv);
    }
  }

  protected save(): void {
    const id = this.eventId();
    this.submitted.set(true);
    if (id === null || !this.canEdit()) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.host.nativeElement.querySelector<HTMLElement>('form .ng-invalid')?.focus();
      return;
    }
    if (this.saving()) {
      return;
    }
    const v = this.form.getRawValue();
    const request: InvitationRequest = {
      title: v.title.trim(),
      templateCode: v.templateCode,
      hostNames: v.hostNames.trim() || null,
      message: v.message.trim() || null,
      venueText: v.venueText.trim() || null,
      dressCode: v.dressCode.trim() || null,
      rsvpDeadline: v.rsvpDeadline || null,
      collectDietary: v.collectDietary,
    };
    this.saving.set(true);
    this.error.set(null);
    this.guestsApi
      .saveInvitation(id, request)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (saved) => {
          this.invitation.set(saved);
          this.notices.show({ tone: 'success', key: 'planning.invitation.saved' });
        },
        error: (err: unknown) => {
          const e = toApiError(err);
          if (!applyServerErrors(this.form, e.fields)) {
            this.error.set(e);
          }
        },
      });
  }
}

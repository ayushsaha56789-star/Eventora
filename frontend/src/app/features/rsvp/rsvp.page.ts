import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject, input, signal } from '@angular/core';
import { rxResource, takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Meta } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { finalize, throwError } from 'rxjs';
import { ApiError, isEndpointPending, toApiError } from '../../core/api/api-error';
import { RsvpApi } from '../../core/api/planning-api';
import { DIETARY_CHOICES, Dietary, RsvpPage as RsvpPageData, RsvpReplyRequest } from '../../core/api/planning.models';
import { LanguageService } from '../../core/i18n/language.service';
import { wholeNumber } from '../../shared/forms/validators';
import { EvDateTimePipe } from '../../shared/pipes/date-time.pipes';
import { PendingFeature } from '../../shared/ui/pending-feature';
import { EmptyState, ErrorState, FormAlert } from '../../shared/ui/status-blocks';
import { InvitationCard, InvitationView } from '../planning/invitation-card';

/** Private link codes: 32 random bytes as URL-safe Base64 (as RsvpTokens.java makes them). */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

type Answer = 'ATTENDING' | 'DECLINED';

/** The invitation part of the server's answer, in the shape the card takes. */
export function invitationViewOf(page: RsvpPageData): InvitationView {
  return {
    ...page.invitation,
    eventType: page.event.eventType,
    // A listed type's code lets its name follow the guest's language; older servers send the name only.
    eventTypeCode: page.event.eventTypeCode ?? null,
    date: page.event.date,
    startTime: page.event.startTime,
    endTime: page.event.endTime,
    city: page.event.city,
    demo: page.event.demo,
  };
}

/**
 * The page a guest opens from their private invitation link (`/rsvp/:token`). No account is
 * needed: the link is the key. The guest sees the invitation and replies; what is shown after
 * replying is the reply the server saved, never an assumed success.
 */
@Component({
  selector: 'ev-rsvp-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    EvDateTimePipe,
    EmptyState,
    ErrorState,
    FormAlert,
    PendingFeature,
    InvitationCard,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './rsvp.page.html',
})
export class RsvpPage implements OnDestroy {
  private readonly rsvpApi = inject(RsvpApi);
  private readonly language = inject(LanguageService);
  private readonly meta = inject(Meta);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Route parameter. */
  readonly token = input<string>();

  protected readonly dietaryChoices = DIETARY_CHOICES;
  protected readonly validToken = computed(() => {
    const t = this.token() ?? '';
    return TOKEN_PATTERN.test(t) ? t : null;
  });

  protected readonly page = rxResource({
    params: () => this.validToken(),
    stream: ({ params: token }) =>
      token === null
        ? throwError(() => new ApiError(404, 'NOT_FOUND', 'Invitation not found.'))
        : this.rsvpApi.view(token),
  });

  /** The server has no RSVP endpoint yet (a backend without Phase 4): say so, not "invitation not found". */
  protected readonly pending = computed(() => isEndpointPending(this.page.error() ? toApiError(this.page.error()) : null));
  protected readonly loadError = computed(() =>
    this.page.error() && !this.pending() ? toApiError(this.page.error()) : null,
  );
  protected readonly data = computed(() => (this.page.hasValue() ? this.page.value() : null));
  protected readonly view = computed(() => {
    const d = this.data();
    return d ? invitationViewOf(d) : null;
  });
  protected readonly replied = computed(() => {
    const r = this.data()?.response;
    return r === 'ATTENDING' || r === 'DECLINED';
  });
  protected readonly calendarHref = computed(() => {
    const token = this.validToken();
    return token ? this.rsvpApi.calendarUrl(token, this.language.current()) : null;
  });
  /** A cancelled event or a "no" needs no calendar entry. */
  protected readonly showCalendar = computed(() => {
    const d = this.data();
    return d !== null && d.closedReason !== 'EVENT_CANCELLED' && d.closedReason !== 'EVENT_PAST'
      && d.closedReason !== 'EVENT_COMPLETED' && d.response !== 'DECLINED';
  });

  /** The form is shown for a first reply, or when the guest chooses to change theirs. */
  protected readonly editing = signal(false);
  protected readonly showForm = computed(() => {
    const d = this.data();
    return d !== null && d.open && (!this.replied() || this.editing());
  });
  protected readonly saving = signal(false);
  protected readonly saveError = signal<ApiError | null>(null);
  /** Set from the server's answer after a reply was saved. */
  protected readonly savedNow = signal<Answer | null>(null);
  protected readonly countError = signal(false);

  protected readonly form = this.fb.group({
    response: this.fb.control<Answer | ''>('', Validators.required),
    attendeeCount: this.fb.control<number | null>(null, [Validators.min(1), wholeNumber]),
    dietary: this.fb.control<Dietary | ''>(''),
    note: ['', Validators.maxLength(500)],
  });
  protected readonly answer = toSignal(this.form.controls.response.valueChanges, { initialValue: '' as Answer | '' });
  protected readonly triedSubmit = signal(false);

  constructor() {
    // The link is private: keep it out of search engines and out of the Referer header.
    this.meta.updateTag({ name: 'robots', content: 'noindex, nofollow' });
    this.meta.updateTag({ name: 'referrer', content: 'no-referrer' });

    // Choosing "yes" starts the count at the whole party, which the guest can lower.
    this.form.controls.response.valueChanges.pipe(takeUntilDestroyed()).subscribe((r) => {
      const count = this.form.controls.attendeeCount;
      if (r === 'ATTENDING' && count.value === null) {
        count.setValue(this.data()?.partySize ?? 1);
      }
    });
  }

  ngOnDestroy(): void {
    this.meta.removeTag('name="robots"');
    this.meta.removeTag('name="referrer"');
  }

  protected changeReply(): void {
    const d = this.data();
    if (!d) {
      return;
    }
    this.fillForm(d);
    this.savedNow.set(null);
    this.saveError.set(null);
    this.editing.set(true);
  }

  protected cancelChange(): void {
    this.editing.set(false);
    this.saveError.set(null);
  }

  private fillForm(d: RsvpPageData): void {
    this.triedSubmit.set(false);
    this.countError.set(false);
    this.form.reset({
      response: d.response === 'PENDING' ? '' : d.response,
      attendeeCount: d.attendeeCount ?? d.partySize,
      dietary: d.dietary ?? '',
      note: d.note ?? '',
    });
  }

  protected send(): void {
    const d = this.data();
    const token = this.validToken();
    if (!d || !token || this.saving()) {
      return;
    }
    this.triedSubmit.set(true);
    const v = this.form.getRawValue();
    if (v.response === '') {
      return;
    }
    const attending = v.response === 'ATTENDING';
    const count = d.partySize === 1 ? 1 : v.attendeeCount;
    const badCount =
      attending && (count === null || !Number.isInteger(count) || count < 1 || count > d.partySize);
    this.countError.set(badCount);
    if (badCount || this.form.controls.note.invalid) {
      return;
    }

    const reply: RsvpReplyRequest = {
      response: v.response,
      attendeeCount: attending ? count : null,
      dietary: attending && d.invitation.collectDietary && v.dietary ? v.dietary : null,
      note: v.note.trim() || null,
    };
    this.saving.set(true);
    this.saveError.set(null);
    this.rsvpApi
      .reply(token, reply)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (saved) => {
          this.page.set(saved);
          this.editing.set(false);
          this.savedNow.set(saved.response === 'PENDING' ? null : saved.response);
        },
        error: (err: unknown) => {
          const e = toApiError(err);
          this.saveError.set(e);
          // Replies closed (deadline, cancelled event) or the link was replaced: show the new state.
          if (e.code === 'RSVP_CLOSED' || e.status === 404) {
            this.editing.set(false);
            this.page.reload();
          }
        },
      });
  }
}

import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { finalize, throwError } from 'rxjs';
import { PlannedEvent } from '../../core/api/api.models';
import { ApiError, isEndpointPending, toApiError } from '../../core/api/api-error';
import { GuestApi } from '../../core/api/planning-api';
import { DIETARY_CHOICES, Dietary, Guest, GuestList } from '../../core/api/planning.models';
import { formatDate } from '../../core/format/dates';
import { CountKeyPipe, countKey } from '../../core/i18n/count-key';
import { LanguageService } from '../../core/i18n/language.service';
import { NoticeService } from '../../core/notice/notice.service';
import { EvDateTimePipe } from '../../shared/pipes/date-time.pipes';
import { PendingFeature } from '../../shared/ui/pending-feature';
import { EmptyState, ErrorState, FormAlert } from '../../shared/ui/status-blocks';
import { GuestBulkForm } from './guest-bulk-form';
import { GuestForm } from './guest-form';
import { displayPhone, rsvpLink, whatsappLink } from './guest-helpers';
import { GuestReplyForm } from './guest-reply-form';
import { PlanningHeader, parseEventId } from './planning-header';

export type GuestFilter = 'ALL' | 'PENDING' | 'ATTENDING' | 'DECLINED' | 'NOT_INVITED';
export const GUEST_FILTERS: readonly GuestFilter[] = ['ALL', 'PENDING', 'ATTENDING', 'DECLINED', 'NOT_INVITED'];

type RowMode = 'edit' | 'reply' | 'delete' | 'link';

/** Free text search over the guest's name, group, phone and email. */
export function matchesGuest(g: Guest, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (q === '') {
    return true;
  }
  const digits = q.replace(/\D/g, '');
  return (
    g.name.toLowerCase().includes(q) ||
    (g.groupLabel ?? '').toLowerCase().includes(q) ||
    (g.email ?? '').toLowerCase().includes(q) ||
    (digits.length >= 3 && (g.phone ?? '').includes(digits))
  );
}

export function filterGuests(guests: readonly Guest[], filter: GuestFilter, query: string): Guest[] {
  return guests.filter((g) => {
    const byStatus =
      filter === 'ALL' ? true : filter === 'NOT_INVITED' ? g.invitedAt === null : g.response === filter;
    return byStatus && matchesGuest(g, query);
  });
}

/**
 * The guest list of an event (`/app/events/:id/guests`): add guests one by one or pasted in bulk,
 * share each guest's private RSVP link through a free `wa.me` link or by copying it, record
 * replies taken by phone, and see who is coming with their food preferences.
 */
@Component({
  selector: 'ev-guests-page',
  imports: [
    FormsModule,
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    CountKeyPipe,
    EvDateTimePipe,
    EmptyState,
    ErrorState,
    FormAlert,
    PendingFeature,
    PlanningHeader,
    GuestForm,
    GuestBulkForm,
    GuestReplyForm,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './guests.page.html',
})
export class GuestsPage {
  private readonly guestsApi = inject(GuestApi);
  private readonly notices = inject(NoticeService);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);
  private readonly document = inject(DOCUMENT);

  /** Route parameter. */
  readonly id = input<string>();

  protected readonly eventId = computed(() => parseEventId(this.id()));
  protected readonly filters = GUEST_FILTERS;
  protected readonly dietaryChoices = DIETARY_CHOICES;
  protected readonly displayPhone = displayPhone;

  protected readonly list = rxResource({
    params: () => ({ id: this.eventId() }),
    stream: ({ params }) =>
      params.id === null
        ? throwError(() => new ApiError(404, 'NOT_FOUND', 'Event not found.'))
        : this.guestsApi.list(params.id),
  });
  /** For the invitation's title in shared messages; the event title is used if it fails. */
  private readonly invitation = rxResource({
    params: () => this.eventId(),
    stream: ({ params: id }) =>
      id === null ? throwError(() => new ApiError(404, 'NOT_FOUND', 'Event not found.')) : this.guestsApi.invitation(id),
  });

  protected readonly event = signal<PlannedEvent | null>(null);
  /** The server has no guests endpoint yet (a backend without Phase 4): say so, not "event not found". */
  protected readonly pending = computed(() => isEndpointPending(this.list.error() ? toApiError(this.list.error()) : null));
  protected readonly loadError = computed(() =>
    this.list.error() && !this.pending() ? toApiError(this.list.error()) : null,
  );
  protected readonly data = computed<GuestList | null>(() => (this.list.hasValue() ? this.list.value() : null));
  protected readonly canEdit = computed(() => this.data()?.canEdit ?? false);

  protected readonly filter = signal<GuestFilter>('ALL');
  protected readonly query = signal('');
  protected readonly visible = computed(() => filterGuests(this.data()?.guests ?? [], this.filter(), this.query()));
  protected readonly counts = computed<Record<GuestFilter, number>>(() => {
    const guests = this.data()?.guests ?? [];
    return {
      ALL: guests.length,
      PENDING: guests.filter((g) => g.response === 'PENDING').length,
      ATTENDING: guests.filter((g) => g.response === 'ATTENDING').length,
      DECLINED: guests.filter((g) => g.response === 'DECLINED').length,
      NOT_INVITED: guests.filter((g) => g.invitedAt === null).length,
    };
  });
  protected readonly groups = computed(() =>
    [...new Set((this.data()?.guests ?? []).map((g) => g.groupLabel).filter((g): g is string => !!g))].sort(),
  );
  protected readonly dietary = computed(() => {
    const counts = this.data()?.summary.dietary ?? {};
    return DIETARY_CHOICES.map((d) => ({ dietary: d, count: counts[d] ?? 0 })).filter((d) => d.count > 0);
  });

  /** Which add panel is open. */
  protected readonly panel = signal<'none' | 'one' | 'many'>('none');
  /** The guest whose row shows a form or a confirmation. */
  protected readonly active = signal<{ id: number; mode: RowMode } | null>(null);
  /** A row action in flight (delete, new link, invited). */
  protected readonly busy = signal<number | null>(null);
  protected readonly rowError = signal<{ id: number; error: ApiError } | null>(null);

  protected setEvent(e: PlannedEvent): void {
    this.event.set(e);
  }

  protected isActive(g: Guest, mode: RowMode): boolean {
    const a = this.active();
    return a !== null && a.id === g.id && a.mode === mode;
  }

  protected open(g: Guest, mode: RowMode): void {
    this.rowError.set(null);
    this.active.set(this.isActive(g, mode) ? null : { id: g.id, mode });
  }

  protected closeRow(): void {
    this.active.set(null);
  }

  // ---- Saving ----

  protected guestAdded(g: Guest): void {
    this.notices.show({ tone: 'success', key: 'planning.guests.added', params: { name: g.name } });
    this.list.reload();
  }

  protected guestsAdded(list: GuestList): void {
    const before = this.data()?.guests.length ?? 0;
    this.list.set(list);
    this.panel.set('none');
    const count = Math.max(list.guests.length - before, 0);
    this.notices.show({ tone: 'success', key: countKey('planning.guests.bulk.added', count), params: { count } });
  }

  protected guestSaved(g: Guest, key: string): void {
    this.active.set(null);
    this.notices.show({ tone: 'success', key, params: { name: g.name } });
    this.list.reload();
  }

  protected deleteGuest(g: Guest): void {
    this.run(g, this.guestsApi.delete(this.eventId()!, g.id), () => {
      this.active.set(null);
      this.notices.show({ tone: 'success', key: 'planning.guests.deleted', params: { name: g.name } });
    });
  }

  protected newLink(g: Guest): void {
    this.run(g, this.guestsApi.newLink(this.eventId()!, g.id), () => {
      this.active.set(null);
      this.notices.show({ tone: 'success', key: 'planning.guests.linkReplaced', params: { name: g.name } });
    });
  }

  protected setInvited(g: Guest, invited: boolean): void {
    this.run(g, this.guestsApi.setInvited(this.eventId()!, g.id, invited), () => {
      if (!invited) {
        this.notices.show({ tone: 'info', key: 'planning.guests.markedNotInvited', params: { name: g.name } });
      }
    });
  }

  private run(g: Guest, call: ReturnType<GuestApi['delete']>, done: () => void): void {
    if (this.busy() !== null) {
      return;
    }
    this.busy.set(g.id);
    this.rowError.set(null);
    call.pipe(finalize(() => this.busy.set(null))).subscribe({
      next: () => {
        done();
        this.list.reload();
      },
      error: (err: unknown) => this.rowError.set({ id: g.id, error: toApiError(err) }),
    });
  }

  // ---- Sharing ----

  protected linkOf(g: Guest): string | null {
    return g.rsvpToken ? rsvpLink(this.document.location.origin, g.rsvpToken) : null;
  }

  /** The message sent on WhatsApp, in the language the host is using. */
  protected messageFor(g: Guest): string {
    const link = this.linkOf(g) ?? '';
    const e = this.event();
    const inv = this.invitation.hasValue() ? this.invitation.value() : null;
    const title = inv?.title || e?.title || '';
    const date = e ? formatDate(e.eventDate, this.language.current(), 'long') : '';
    const key = date ? 'planning.guests.whatsappText' : 'planning.guests.whatsappTextNoDate';
    return this.translate.instant(key, { name: g.name, title, date, link }) as string;
  }

  protected whatsappHref(g: Guest): string {
    return whatsappLink(g.phone, this.messageFor(g));
  }

  /** Opening WhatsApp counts as sending the invitation (the first time is kept). */
  protected sentOnWhatsapp(g: Guest): void {
    if (g.invitedAt === null) {
      this.setInvited(g, true);
    }
  }

  protected async copyLink(g: Guest): Promise<void> {
    const link = this.linkOf(g);
    if (!link) {
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      this.notices.show({ tone: 'success', key: 'planning.guests.linkCopied', params: { name: g.name } });
    } catch {
      // Clipboard access can be refused; the link is shown in the row so it can be copied by hand.
      this.active.set({ id: g.id, mode: 'link' });
    }
  }

  protected dietaryLabel(d: Dietary | null): string {
    return d ? `planning.dietary.${d}` : 'planning.dietary.notSaid';
  }
}

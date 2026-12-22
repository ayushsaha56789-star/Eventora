import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from './api-client';
import {
  EventMember,
  EventTeam,
  InviteAccepted,
  InvitePreview,
  InviteRequest,
  InviteRole,
  SharedExpense,
  Shortlist,
  ShortlistAddRequest,
  ShortlistItem,
  Vote,
} from './team.models';

/** The people on an event (Phase 8). Inviting, changing roles and removing are the owner's. */
@Injectable({ providedIn: 'root' })
export class TeamApi {
  private readonly api = inject(ApiClient);

  team(eventId: number): Observable<EventTeam> {
    return this.api.get<EventTeam>(`/events/${eventId}/members`);
  }

  invite(eventId: number, invite: InviteRequest): Observable<EventMember> {
    return this.api.post<EventMember>(`/events/${eventId}/members`, invite);
  }

  changeRole(eventId: number, memberId: number, role: InviteRole): Observable<EventMember> {
    return this.api.patch<EventMember>(`/events/${eventId}/members/${memberId}`, { role });
  }

  /** The owner removes someone (or cancels an invitation); a member removes themselves to leave. */
  remove(eventId: number, memberId: number): Observable<unknown> {
    return this.api.delete<unknown>(`/events/${eventId}/members/${memberId}`);
  }

  /** A new private link for an open or expired invitation; the old link stops working. */
  renewLink(eventId: number, memberId: number): Observable<EventMember> {
    return this.api.post<EventMember>(`/events/${eventId}/members/${memberId}/link`, null);
  }
}

/** The private invitation link. Viewing and declining need no account; accepting does. */
@Injectable({ providedIn: 'root' })
export class InviteApi {
  private readonly api = inject(ApiClient);

  preview(token: string): Observable<InvitePreview> {
    return this.api.get<InvitePreview>(`/events/invites/${encodeURIComponent(token)}`);
  }

  accept(token: string): Observable<InviteAccepted> {
    return this.api.post<InviteAccepted>(`/events/invites/${encodeURIComponent(token)}/accept`, null);
  }

  decline(token: string): Observable<InvitePreview> {
    return this.api.post<InvitePreview>(`/events/invites/${encodeURIComponent(token)}/decline`, null);
  }
}

/** The event's shared shortlist and the members' votes. */
@Injectable({ providedIn: 'root' })
export class ShortlistApi {
  private readonly api = inject(ApiClient);

  list(eventId: number): Observable<Shortlist> {
    return this.api.get<Shortlist>(`/events/${eventId}/shortlist`);
  }

  add(eventId: number, item: ShortlistAddRequest): Observable<ShortlistItem> {
    return this.api.post<ShortlistItem>(`/events/${eventId}/shortlist`, item);
  }

  remove(eventId: number, itemId: number): Observable<unknown> {
    return this.api.delete<unknown>(`/events/${eventId}/shortlist/${itemId}`);
  }

  /** `null` takes the member's vote back. */
  vote(eventId: number, itemId: number, vote: Vote | null): Observable<ShortlistItem> {
    return this.api.post<ShortlistItem>(`/events/${eventId}/shortlist/${itemId}/vote`, { vote });
  }
}

/** Who paid an expense. The rest of the expense is edited on the budget page. */
@Injectable({ providedIn: 'root' })
export class ExpenseShareApi {
  private readonly api = inject(ApiClient);

  setPayer(eventId: number, expenseId: number, memberId: number | null): Observable<SharedExpense> {
    return this.api.put<SharedExpense>(`/events/${eventId}/expenses/${expenseId}/paid-by`, { memberId });
  }
}

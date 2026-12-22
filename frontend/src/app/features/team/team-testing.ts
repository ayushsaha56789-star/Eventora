/**
 * Test data for the team and join pages. Only spec files import this.
 */
import { testCategory } from '../../../testing/fixtures';
import { testAuthResponse } from '../../../testing/test-providers';
import { PlannedEvent, Role, UserSummary } from '../../core/api/api.models';
import { Budget, BudgetCategory } from '../../core/api/planning.models';
import { EventMember, EventTeam, InvitePreview, SharedExpense, Shortlist, ShortlistItem } from '../../core/api/team.models';
import { SESSION_STORAGE_KEY } from '../../core/auth/auth.service';

/** A well-formed private link code. */
export const TOKEN = 'k'.repeat(40) + '_-1';

export function seedSession(role: Role, changes: Partial<UserSummary> = {}): void {
  localStorage.clear();
  const res = testAuthResponse({ role, ...changes });
  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ token: res.accessToken, expiresAt: res.expiresAt, user: res.user }));
}

export function member(id: number, changes: Partial<EventMember> = {}): EventMember {
  return {
    id,
    role: 'EDITOR',
    status: 'ACCEPTED',
    name: `Member ${id}`,
    email: `member${id}@example.com`,
    you: false,
    invitedAt: '2026-12-01T10:00:00Z',
    respondedAt: '2026-12-02T10:00:00Z',
    inviteToken: null,
    inviteExpiresAt: null,
    ...changes,
  };
}

export function item(id: number, changes: Partial<ShortlistItem> = {}): ShortlistItem {
  return {
    id,
    vendor: {
      slug: `vendor-${id}`,
      businessName: `Vendor ${id}`,
      city: 'Pune',
      primaryCategory: testCategory('caterers', { name: 'Caterers', icon: 'utensils-crossed' }),
      ratingAvg: 4.5,
      reviewCount: 12,
      coverImageUrl: null,
      demo: false,
    },
    package: { id: 100 + id, name: `Package ${id}`, price: 50000, priceUnit: 'FIXED', demo: false },
    note: null,
    addedBy: { memberId: 1, name: 'Asha Verma' },
    addedAt: `2026-12-${String(10 + id).padStart(2, '0')}T10:00:00Z`,
    up: 0,
    down: 0,
    myVote: null,
    votes: [],
    available: true,
    canRemove: true,
    ...changes,
  };
}

export function expense(id: number, paidAmount: number, payer: number | null | undefined): SharedExpense {
  const e: SharedExpense = {
    id,
    title: `Expense ${id}`,
    amount: paidAmount,
    paidAmount,
    pending: 0,
    dueDate: null,
    note: null,
    categoryId: null,
    categoryName: null,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
  };
  if (payer !== undefined) {
    e.paidBy = payer === null ? null : { memberId: payer, name: `Member ${payer}` };
  }
  return e;
}

export function teamOf(members: EventMember[], changes: Partial<EventTeam> = {}): EventTeam {
  return { eventId: 7, myRole: 'OWNER', myMemberId: 1, canManage: true, memberLimit: 10, members, ...changes };
}

export function shortlistOf(items: ShortlistItem[], changes: Partial<Shortlist> = {}): Shortlist {
  return { eventId: 7, canAdd: true, canVote: true, limit: 30, items, ...changes };
}

function emptyCategory(): BudgetCategory {
  return {
    id: null,
    name: 'Other',
    service: null,
    allocated: null,
    committed: 0,
    paid: 0,
    pending: 0,
    remaining: null,
    usedPercent: null,
    over: false,
    bookingCount: 0,
    expenseCount: 0,
  };
}

export function budgetWith(expenses: SharedExpense[], changes: Partial<Budget> = {}): Budget {
  return {
    eventId: 7,
    canEdit: true,
    categories: [],
    uncategorised: emptyCategory(),
    totals: {
      totalBudget: null,
      allocated: 0,
      unallocated: null,
      committed: 0,
      paid: 0,
      pending: 0,
      remaining: null,
      usedPercent: null,
      guestCount: null,
      budgetPerGuest: null,
      committedPerGuest: null,
      openEstimates: 0,
    },
    alerts: [],
    bookings: [],
    expenses,
    ...changes,
  };
}

export function plannedEvent(changes: Partial<PlannedEvent> = {}): PlannedEvent {
  return {
    id: 7,
    title: 'Our wedding',
    eventType: { code: 'wedding', name: 'Wedding', icon: 'heart' },
    customCategoryName: null,
    description: null,
    eventDate: '2027-02-14',
    startTime: null,
    endTime: null,
    city: 'Pune',
    venueAddress: null,
    guestCount: 150,
    totalBudget: null,
    status: 'PLANNING',
    myRole: 'OWNER',
    demo: false,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    ...changes,
  };
}

export function invitePreview(changes: Partial<InvitePreview> = {}): InvitePreview {
  return {
    event: {
      title: 'Our wedding',
      eventType: { code: 'wedding', name: 'Wedding', icon: 'heart' },
      customCategoryName: null,
      eventDate: '2027-02-14',
      city: 'Pune',
      demo: false,
    },
    invitedBy: 'Zoya Khan',
    role: 'EDITOR',
    inviteEmail: 'as***@example.com',
    status: 'INVITED',
    open: true,
    closedReason: null,
    expiresAt: '2027-01-05T10:00:00Z',
    ...changes,
  };
}

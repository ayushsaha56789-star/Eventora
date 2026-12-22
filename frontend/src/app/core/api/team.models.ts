import { EventTypeSummary, MemberRole, PriceUnit, VendorCategory } from './api.models';
import { Expense } from './planning.models';

/*
 * Phase 8: planning an event together. The owner invites people by email, each with a role.
 * Members share a shortlist of vendors and packages and vote on it, and record who paid which
 * expense. The server checks every rule; these types only describe what it returns.
 */

// ---- Members ----

/** The owner gives one of these; there is only ever one OWNER, the event's creator. */
export type InviteRole = Exclude<MemberRole, 'OWNER'>;
export const INVITE_ROLES: readonly InviteRole[] = ['EDITOR', 'VIEWER'];

export type MemberStatus = 'INVITED' | 'ACCEPTED' | 'DECLINED';

/**
 * One person on the event. `name` is set once an account accepted. `email` is shown to the
 * owner, and to each member for their own row; others get null. `inviteToken` (the private link
 * code) is given to the owner only, while the invitation is open.
 */
export interface EventMember {
  id: number;
  role: MemberRole;
  status: MemberStatus;
  name: string | null;
  email: string | null;
  you: boolean;
  /** Null for the owner's row. */
  invitedAt: string | null;
  respondedAt: string | null;
  inviteToken: string | null;
  /** When the private link stops working; null once answered. */
  inviteExpiresAt: string | null;
}

/**
 * The people on an event. `canManage` is true for the owner while the event is being planned
 * (not cancelled or completed). `memberLimit` counts everyone, the owner included.
 */
export interface EventTeam {
  eventId: number;
  myRole: MemberRole;
  myMemberId: number;
  canManage: boolean;
  memberLimit: number;
  members: EventMember[];
}

export interface InviteRequest {
  email: string;
  role: InviteRole;
}

// ---- Invitations (the person invited) ----

export type InviteClosedReason = 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'EVENT_CLOSED';

/**
 * What the private link shows before signing in. `inviteEmail` is masked (`as***@example.com`)
 * so the person knows which account to use without the link revealing the address.
 */
export interface InvitePreview {
  event: {
    title: string;
    eventType: EventTypeSummary;
    customCategoryName: string | null;
    eventDate: string;
    city: string;
    demo: boolean;
  };
  invitedBy: string;
  role: InviteRole;
  inviteEmail: string;
  status: MemberStatus;
  open: boolean;
  closedReason: InviteClosedReason | null;
  expiresAt: string | null;
}

export interface InviteAccepted {
  eventId: number;
  role: InviteRole;
}

// ---- Shortlist and votes ----

export type Vote = 'UP' | 'DOWN';

export interface ShortlistVote {
  memberId: number;
  name: string;
  vote: Vote;
  you: boolean;
}

/**
 * A vendor, or one of its packages, that a member put forward for the event. `available` turns
 * false once the vendor or the package is no longer offered. `canRemove` is true for the owner,
 * editors and whoever added it, while the event is being planned.
 */
export interface ShortlistItem {
  id: number;
  vendor: {
    slug: string;
    businessName: string;
    city: string;
    primaryCategory: VendorCategory;
    ratingAvg: number | null;
    reviewCount: number;
    coverImageUrl: string | null;
    demo: boolean;
  };
  package: {
    id: number;
    name: string;
    price: number;
    priceUnit: PriceUnit;
    demo: boolean;
  } | null;
  note: string | null;
  addedBy: { memberId: number; name: string };
  addedAt: string;
  up: number;
  down: number;
  myVote: Vote | null;
  votes: ShortlistVote[];
  available: boolean;
  canRemove: boolean;
}

/** `canAdd`: owner and editors. `canVote`: every member. Both only while the event is being planned. */
export interface Shortlist {
  eventId: number;
  canAdd: boolean;
  canVote: boolean;
  limit: number;
  items: ShortlistItem[];
}

export interface ShortlistAddRequest {
  vendorSlug: string;
  packageId: number | null;
  note: string | null;
}

export const SHORTLIST_NOTE_MAX = 300;

// ---- Shared expenses ----

export interface ExpensePayer {
  memberId: number;
  name: string;
}

/**
 * An expense from the budget, with the member who paid it. A server without shared expenses
 * leaves `paidBy` out altogether (undefined), which the page reports instead of guessing.
 */
export type SharedExpense = Expense & { paidBy?: ExpensePayer | null };

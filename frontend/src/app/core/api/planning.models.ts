/*
 * Shapes of the Phase 4 planning API: budget and expenses, the checklist, the guest list with
 * invitations, and the public RSVP page. Amounts are rupees (two decimals), dates `YYYY-MM-DD`,
 * instants ISO-8601. Every budget figure is worked out by the backend; the frontend only shows it.
 */

// ---- Shared ----

/** A vendor service type (for example "caterers"), as the planning tools link to it. */
export interface PlanningService {
  code: string;
  name: string;
  icon: string | null;
}

// ---- Budget ----

export type BudgetAlertType = 'NO_TOTAL' | 'OVER_BUDGET' | 'NEAR_LIMIT' | 'ALLOCATION_EXCEEDS_TOTAL' | 'CATEGORY_OVER';

/** `allocated`, `remaining` and `usedPercent` are null for the uncategorised row. */
export interface BudgetCategory {
  id: number | null;
  name: string;
  service: PlanningService | null;
  allocated: number | null;
  committed: number;
  paid: number;
  pending: number;
  remaining: number | null;
  usedPercent: number | null;
  over: boolean;
  bookingCount: number;
  expenseCount: number;
}

export interface BudgetTotals {
  totalBudget: number | null;
  allocated: number;
  unallocated: number | null;
  committed: number;
  paid: number;
  pending: number;
  remaining: number | null;
  usedPercent: number | null;
  guestCount: number | null;
  budgetPerGuest: number | null;
  committedPerGuest: number | null;
  /** Sum of estimates for bookings still being discussed (not committed). */
  openEstimates: number;
}

/** `categoryId` is set for CATEGORY_OVER; `amount` is how far over, or for NEAR_LIMIT how much is left. */
export interface BudgetAlert {
  type: BudgetAlertType;
  categoryId: number | null;
  amount: number | null;
}

export type EstimateKind = 'QUOTE' | 'PACKAGE';

/**
 * A booking as the budget sees it. A booking still being discussed commits nothing and carries an
 * `estimate` instead. `bookingId`/`bookingRef` are given only to the customer who made it.
 */
export interface BudgetBookingLine {
  bookingId: number | null;
  bookingRef: string | null;
  vendorName: string;
  vendorSlug: string | null;
  service: PlanningService | null;
  status: string;
  categoryId: number | null;
  committed: number;
  paid: number;
  estimate: number | null;
  estimateKind: EstimateKind | null;
  demo: boolean;
}

export interface Expense {
  id: number;
  title: string;
  amount: number;
  paidAmount: number;
  pending: number;
  dueDate: string | null;
  note: string | null;
  categoryId: number | null;
  categoryName: string | null;
  createdAt: string;
  updatedAt: string;
}

/** `canEdit` is false for viewers and once the event is cancelled or completed. */
export interface Budget {
  eventId: number;
  canEdit: boolean;
  categories: BudgetCategory[];
  uncategorised: BudgetCategory;
  totals: BudgetTotals;
  alerts: BudgetAlert[];
  bookings: BudgetBookingLine[];
  expenses: Expense[];
}

export interface BudgetCategoryRequest {
  /** Keeps the category's expenses; leave out for a new category. */
  id?: number | null;
  name: string;
  serviceCode?: string | null;
  allocated: number;
}

/** Replaces the plan: categories left out are removed and their expenses become uncategorised. */
export interface BudgetPlanRequest {
  totalBudget: number | null;
  categories: BudgetCategoryRequest[];
}

export interface BudgetSuggestionRow {
  name: string;
  service: PlanningService | null;
  percent: number;
  amount: number | null;
  essential: boolean;
}

/** A sample split by the usual shares for the event type. Not a quote. */
export interface BudgetSuggestion {
  totalBudget: number | null;
  sample: boolean;
  rows: BudgetSuggestionRow[];
}

export interface ExpenseRequest {
  title: string;
  amount: number;
  paidAmount: number | null;
  dueDate: string | null;
  note: string | null;
  categoryId: number | null;
}

export const BUDGET_MAX_CATEGORIES = 30;
export const BUDGET_AMOUNT_MAX = 100_000_000;

// ---- Checklist ----

export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH';
export const TASK_PRIORITIES: readonly TaskPriority[] = ['HIGH', 'MEDIUM', 'LOW'];

/** `overdue` is true for an open task whose due date has passed (India time). */
export interface ChecklistTask {
  id: number;
  title: string;
  note: string | null;
  dueDate: string | null;
  priority: TaskPriority;
  service: PlanningService | null;
  done: boolean;
  doneAt: string | null;
  suggested: boolean;
  overdue: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ChecklistSummary {
  total: number;
  done: number;
  open: number;
  overdue: number;
  dueThisWeek: number;
  percentDone: number;
}

/** Open tasks first by due date, then priority; done tasks after. */
export interface Checklist {
  eventId: number;
  canEdit: boolean;
  summary: ChecklistSummary;
  tasks: ChecklistTask[];
}

export interface SuggestedTasksResult {
  added: number;
  checklist: Checklist;
}

export interface TaskRequest {
  title: string;
  note: string | null;
  dueDate: string | null;
  priority: TaskPriority;
  serviceCode: string | null;
  done: boolean;
}

export const CHECKLIST_MAX_TASKS = 300;

// ---- Guests and invitations ----

export type RsvpResponse = 'PENDING' | 'ATTENDING' | 'DECLINED';
export const RSVP_RESPONSES: readonly RsvpResponse[] = ['PENDING', 'ATTENDING', 'DECLINED'];

export type Dietary = 'NONE' | 'VEG' | 'NON_VEG' | 'VEGAN' | 'JAIN' | 'OTHER';
export const DIETARY_CHOICES: readonly Dietary[] = ['NONE', 'VEG', 'NON_VEG', 'VEGAN', 'JAIN', 'OTHER'];

/** `rsvpToken` (the private link code) is given only to members who can edit the event. */
export interface Guest {
  id: number;
  name: string;
  /** Digits with the country code, ready for `https://wa.me/<phone>`. */
  phone: string | null;
  email: string | null;
  groupLabel: string | null;
  partySize: number;
  response: RsvpResponse;
  attendeeCount: number | null;
  dietary: Dietary | null;
  rsvpNote: string | null;
  respondedAt: string | null;
  invitedAt: string | null;
  rsvpToken: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Parties are guest entries; people add up party sizes. `dietary` counts attending people. */
export interface RsvpSummary {
  parties: number;
  invitedParties: number;
  pending: number;
  attending: number;
  declined: number;
  invitedPeople: number;
  expectedPeople: number;
  awaitingPeople: number;
  dietary: Partial<Record<Dietary, number>>;
}

export interface GuestList {
  eventId: number;
  canEdit: boolean;
  summary: RsvpSummary;
  guests: Guest[];
}

export interface GuestRequest {
  name: string;
  phone: string | null;
  email: string | null;
  groupLabel: string | null;
  partySize: number;
}

/** The host records a reply (for example after a phone call). PENDING clears it. */
export interface HostReplyRequest {
  response: RsvpResponse;
  attendeeCount: number | null;
  dietary: Dietary | null;
  note: string | null;
}

export const GUESTS_MAX = 1000;
export const GUESTS_BULK_MAX = 200;
export const PARTY_SIZE_MAX = 50;

export type InvitationTemplate = 'classic' | 'floral' | 'festive' | 'minimal';
export const INVITATION_TEMPLATES: readonly InvitationTemplate[] = ['classic', 'floral', 'festive', 'minimal'];

/** `saved` is false until the host saves one; the fields are then defaults from the event. */
export interface Invitation {
  eventId: number;
  saved: boolean;
  templateCode: InvitationTemplate;
  title: string;
  hostNames: string | null;
  message: string | null;
  venueText: string | null;
  dressCode: string | null;
  rsvpDeadline: string | null;
  collectDietary: boolean;
  updatedAt: string | null;
}

export interface InvitationRequest {
  title: string;
  templateCode: InvitationTemplate;
  hostNames: string | null;
  message: string | null;
  venueText: string | null;
  dressCode: string | null;
  rsvpDeadline: string | null;
  collectDietary: boolean;
}

// ---- Public RSVP page ----

export type RsvpClosedReason = 'EVENT_CANCELLED' | 'EVENT_COMPLETED' | 'EVENT_PAST' | 'DEADLINE_PASSED';

/** Only what a guest needs: no ids, budget, bookings, other guests or the host's contact details. */
export interface RsvpPage {
  guestName: string;
  partySize: number;
  response: RsvpResponse;
  attendeeCount: number | null;
  dietary: Dietary | null;
  note: string | null;
  respondedAt: string | null;
  open: boolean;
  closedReason: RsvpClosedReason | null;
  invitation: {
    templateCode: InvitationTemplate;
    title: string;
    hostNames: string | null;
    message: string | null;
    venueText: string | null;
    dressCode: string | null;
    rsvpDeadline: string | null;
    collectDietary: boolean;
  };
  event: {
    /** The event type's name (or the host's own name for a custom type). */
    eventType: string;
    /** A listed event type's code, so its name can follow the guest's language; null for the host's own type. */
    eventTypeCode?: string | null;
    date: string;
    startTime: string | null;
    endTime: string | null;
    city: string;
    demo: boolean;
  };
}

/** A guest's reply: ATTENDING or DECLINED. */
export interface RsvpReplyRequest {
  response: Exclude<RsvpResponse, 'PENDING'>;
  attendeeCount: number | null;
  dietary: Dietary | null;
  note: string | null;
}

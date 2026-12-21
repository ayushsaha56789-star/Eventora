/*
 * Shapes of the Phase 6 AI assistant API (`/api/ai`). The backend does not have these endpoints
 * yet, so the assistant page shows its error state until it does.
 *
 * Ground rules the backend keeps and the page relies on:
 * - Gemini is called by the backend only. The key never reaches the browser.
 * - Only event details (type, city, date, guest count, budget) are sent to the model, never names,
 *   phone numbers or guest lists.
 * - Money is worked out in Java. A budget result carries the server's own figures; the model only
 *   writes the words around them.
 * - Vendor suggestions are real vendors from the database. The model may only explain why each
 *   one fits, never invent a vendor, a price or a rating.
 * - Without a key, or once the daily quota is used up, actions that have a built-in fallback still
 *   answer (`source: 'FALLBACK'`), and free chat is turned off.
 *
 * Amounts are rupees (two decimals), dates `YYYY-MM-DD`, instants ISO-8601. Message text is plain
 * text, never HTML.
 */

import { Language, VendorCard } from './api.models';
import { BudgetSuggestion, BudgetTotals, PlanningService, TaskPriority } from './planning.models';

// ---- Status ----

/**
 * READY: the model can be used. NOT_CONFIGURED: no key is set on the server.
 * QUOTA_USED: this user's daily limit (or the server's) is used up until `resetsAt`.
 * UNAVAILABLE: the model could not be reached just now.
 */
export type AiState = 'READY' | 'NOT_CONFIGURED' | 'QUOTA_USED' | 'UNAVAILABLE';

export type AiAction =
  | 'plan-event'
  | 'create-budget'
  | 'find-vendors'
  | 'suggest-themes'
  | 'create-checklist'
  | 'explain-budget';

export const AI_ACTIONS: readonly AiAction[] = [
  'plan-event',
  'create-budget',
  'find-vendors',
  'suggest-themes',
  'create-checklist',
  'explain-budget',
];

export interface AiStatus {
  state: AiState;
  /** Free chat needs the model, so it is on only when the state is READY. */
  chatEnabled: boolean;
  /** Actions that can run now: all of them when READY, otherwise those with a built-in fallback. */
  availableActions: AiAction[];
  /** Null when there is no per-user limit (or no key). */
  dailyLimit: number | null;
  remainingToday: number | null;
  /** When the daily count starts again; null without a limit. */
  resetsAt: string | null;
}

// ---- Requests ----

export const AI_MESSAGE_MAX = 1000;
export const AI_NOTE_MAX = 300;

export interface AiChatRequest {
  message: string;
  /** Ground the answer in one of the customer's events. */
  eventId: number | null;
  /** Continue a conversation; null starts a new one. */
  conversationId: number | null;
  /** The language to answer in. */
  language: Language;
}

export interface AiActionRequest {
  eventId: number;
  conversationId: number | null;
  /** Optional extra wish, for example "eco-friendly" or "keep it under ₹2 lakh". */
  note: string | null;
  language: Language;
}

// ---- Structured results ----

/** One step of an event plan, counted back from the event day. */
export interface AiPlanStep {
  title: string;
  detail: string | null;
  /** Weeks before the event; null when timing doesn't matter. */
  weeksBefore: number | null;
  service: PlanningService | null;
}

export interface AiPlanResult {
  kind: 'PLAN';
  summary: string | null;
  steps: AiPlanStep[];
}

/** `suggestion` is the server's own split (Java); `notes` are the model's tips about it. */
export interface AiBudgetResult {
  kind: 'BUDGET';
  suggestion: BudgetSuggestion;
  notes: string[];
}

/** A real vendor from the database, with a short reason it fits the event. */
export interface AiVendorPick {
  vendor: VendorCard;
  reason: string | null;
}

export interface AiVendorsResult {
  kind: 'VENDORS';
  /** The search the picks came from, so the customer can see every match. */
  city: string;
  serviceCode: string | null;
  picks: AiVendorPick[];
}

export interface AiTheme {
  name: string;
  description: string;
  /** Colour names, for example "marigold" or "ivory". */
  colours: string[];
  ideas: string[];
}

export interface AiThemesResult {
  kind: 'THEMES';
  themes: AiTheme[];
}

export interface AiChecklistItem {
  title: string;
  note: string | null;
  /** Days before the event; the due date is worked out by the server when the task is added. */
  daysBefore: number | null;
  priority: TaskPriority;
  service: PlanningService | null;
}

export interface AiChecklistResult {
  kind: 'CHECKLIST';
  items: AiChecklistItem[];
  /** Set once the items have been added to the event's checklist. */
  appliedAt: string | null;
}

/** `totals` are the server's budget figures (Java); `points` explain them in plain words. */
export interface AiBudgetExplanation {
  kind: 'BUDGET_EXPLANATION';
  totals: BudgetTotals;
  points: string[];
}

export type AiResult =
  | AiPlanResult
  | AiBudgetResult
  | AiVendorsResult
  | AiThemesResult
  | AiChecklistResult
  | AiBudgetExplanation;

// ---- Conversations ----

export type AiRole = 'USER' | 'ASSISTANT';

/** AI: written by the model. FALLBACK: the server's built-in answer, used when the model isn't available. */
export type AiSource = 'AI' | 'FALLBACK';

export interface AiMessage {
  id: number;
  role: AiRole;
  /** Plain text. For a USER message from a quick action, the action's label in the chosen language. */
  content: string;
  action: AiAction | null;
  result: AiResult | null;
  /** Null for USER messages. */
  source: AiSource | null;
  createdAt: string;
}

export interface AiEventRef {
  id: number;
  title: string;
}

export interface AiConversationSummary {
  id: number;
  title: string;
  event: AiEventRef | null;
  messageCount: number;
  lastMessageAt: string;
}

export interface AiConversation {
  conversation: AiConversationSummary;
  messages: AiMessage[];
}

/** What a chat message or an action sends back: both new messages, and the quota after them. */
export interface AiExchange {
  conversation: AiConversationSummary;
  question: AiMessage;
  answer: AiMessage;
  status: AiStatus;
}

/** Adding a checklist result to the event. */
export interface AiApplyResult {
  added: number;
  message: AiMessage;
}

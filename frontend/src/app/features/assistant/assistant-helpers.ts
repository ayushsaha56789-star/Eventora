import { PlannedEvent } from '../../core/api/api.models';
import {
  AI_MESSAGE_MAX,
  AI_NOTE_MAX,
  AiAction,
  AiConversationSummary,
  AiExchange,
  AiMessage,
  AiStatus,
} from '../../core/api/ai.models';

export interface ActionMeta {
  action: AiAction;
  /** i18n key segment under `assistant.actions`. */
  key: string;
  icon: string;
}

/** The quick actions, in the order the page shows them. */
export const ACTION_META: readonly ActionMeta[] = [
  { action: 'plan-event', key: 'planEvent', icon: 'wand-sparkles' },
  { action: 'create-budget', key: 'createBudget', icon: 'calculator' },
  { action: 'find-vendors', key: 'findVendors', icon: 'store' },
  { action: 'suggest-themes', key: 'suggestThemes', icon: 'palette' },
  { action: 'create-checklist', key: 'createChecklist', icon: 'clipboard-list' },
  { action: 'explain-budget', key: 'explainBudget', icon: 'wallet' },
];

/** `plan-event` → `planEvent`, the action's i18n key segment. */
export function actionKey(action: AiAction): string {
  return action.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
}

/** Prompts the empty chat offers. They only fill the message box; nothing is sent until the customer does. */
export const STARTER_PROMPTS: readonly string[] = ['bookFirst', 'saveMoney', 'timeline', 'rainPlan'];

/** Events the assistant can help with: still being planned or confirmed, today or later, soonest first. */
export function assistantEvents(events: readonly PlannedEvent[], today: string): PlannedEvent[] {
  return events
    .filter((e) => (e.status === 'PLANNING' || e.status === 'CONFIRMED') && e.eventDate >= today)
    .sort((a, b) => a.eventDate.localeCompare(b.eventDate) || a.id - b.id);
}

/** The asked-for event when it's one of `events`, otherwise the soonest, otherwise none. */
export function pickEvent(events: readonly PlannedEvent[], requested: number | null): number | null {
  if (requested !== null && events.some((e) => e.id === requested)) {
    return requested;
  }
  return events[0]?.id ?? null;
}

/** A query parameter as a positive whole number, or null. */
export function parseId(value: string | null | undefined): number | null {
  if (value === null || value === undefined || !/^\d+$/.test(value)) {
    return null;
  }
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** Why a quick action can't run now, or null when it can. */
export type ActionBlock = 'NO_EVENT' | 'OFFLINE';

export function actionBlock(status: AiStatus, action: AiAction, eventId: number | null): ActionBlock | null {
  if (!status.availableActions.includes(action)) {
    return 'OFFLINE';
  }
  return eventId === null ? 'NO_EVENT' : null;
}

/** True when the action still answers without the model. */
export function worksOffline(status: AiStatus, action: AiAction): boolean {
  return status.state !== 'READY' && status.availableActions.includes(action);
}

/** The trimmed message, or null when it's empty or too long to send. */
export function cleanMessage(text: string): string | null {
  const t = text.trim();
  return t.length > 0 && t.length <= AI_MESSAGE_MAX ? t : null;
}

/** The trimmed wish for an action; empty is fine (null), too long is not (undefined). */
export function cleanNote(text: string): string | null | undefined {
  const t = text.trim();
  if (t.length === 0) {
    return null;
  }
  return t.length <= AI_NOTE_MAX ? t : undefined;
}

/** The thread with an exchange's question and answer added, without repeating a message already there. */
export function appendExchange(messages: readonly AiMessage[], exchange: AiExchange): AiMessage[] {
  const known = new Set(messages.map((m) => m.id));
  return [...messages, ...[exchange.question, exchange.answer].filter((m) => !known.has(m.id))];
}

/** The thread with one message swapped for its newer copy. */
export function replaceMessage(messages: readonly AiMessage[], updated: AiMessage): AiMessage[] {
  return messages.map((m) => (m.id === updated.id ? updated : m));
}

/** The history with `summary` first, replacing its older copy. */
export function upsertConversation(
  list: readonly AiConversationSummary[],
  summary: AiConversationSummary,
): AiConversationSummary[] {
  return [summary, ...list.filter((c) => c.id !== summary.id)];
}

/** "Plan the event" and the like: a quick action's question as the thread shows it. */
export function isActionQuestion(m: AiMessage): boolean {
  return m.role === 'USER' && m.action !== null;
}

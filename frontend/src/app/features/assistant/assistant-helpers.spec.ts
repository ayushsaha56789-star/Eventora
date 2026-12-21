import { PlannedEvent } from '../../core/api/api.models';
import { AI_ACTIONS, AI_MESSAGE_MAX, AI_NOTE_MAX, AiConversationSummary, AiMessage, AiStatus } from '../../core/api/ai.models';
import {
  ACTION_META,
  actionBlock,
  actionKey,
  appendExchange,
  assistantEvents,
  cleanMessage,
  cleanNote,
  parseId,
  pickEvent,
  replaceMessage,
  upsertConversation,
  worksOffline,
} from './assistant-helpers';

function event(id: number, eventDate: string, changes: Partial<PlannedEvent> = {}): PlannedEvent {
  return {
    id,
    title: `Event ${id}`,
    eventType: { code: 'sangeet', name: 'Sangeet', icon: 'music' },
    customCategoryName: null,
    description: null,
    eventDate,
    startTime: null,
    endTime: null,
    city: 'Pune',
    venueAddress: null,
    guestCount: 150,
    totalBudget: 300_000,
    status: 'PLANNING',
    myRole: 'OWNER',
    demo: false,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    ...changes,
  };
}

function status(changes: Partial<AiStatus> = {}): AiStatus {
  return {
    state: 'READY',
    chatEnabled: true,
    availableActions: [...AI_ACTIONS],
    dailyLimit: 20,
    remainingToday: 20,
    resetsAt: '2026-12-21T18:30:00Z',
    ...changes,
  };
}

function message(id: number, changes: Partial<AiMessage> = {}): AiMessage {
  return {
    id,
    role: 'USER',
    content: `Message ${id}`,
    action: null,
    result: null,
    source: null,
    createdAt: '2026-12-21T10:00:00Z',
    ...changes,
  };
}

function summary(id: number, title = `Chat ${id}`): AiConversationSummary {
  return { id, title, event: null, messageCount: 2, lastMessageAt: '2026-12-21T10:00:00Z' };
}

describe('assistant helpers', () => {
  it('has a quick action for every action the API offers, each with its i18n key', () => {
    expect(ACTION_META.map((m) => m.action)).toEqual([...AI_ACTIONS]);
    for (const m of ACTION_META) {
      expect(m.key).toBe(actionKey(m.action));
    }
  });

  it('turns an action into its i18n key segment', () => {
    expect(actionKey('plan-event')).toBe('planEvent');
    expect(actionKey('create-checklist')).toBe('createChecklist');
  });

  it('offers events still being planned or confirmed, from today on, soonest first', () => {
    const events = [
      event(1, '2027-03-01'),
      event(2, '2026-12-20'),
      event(3, '2026-12-21'),
      event(4, '2027-01-10', { status: 'CONFIRMED' }),
      event(5, '2027-01-05', { status: 'CANCELLED' }),
      event(6, '2027-01-06', { status: 'COMPLETED' }),
      event(7, '2027-01-10'),
    ];
    expect(assistantEvents(events, '2026-12-21').map((e) => e.id)).toEqual([3, 4, 7, 1]);
  });

  it('picks the asked-for event when it is offered, otherwise the soonest', () => {
    const events = [event(3, '2027-01-01'), event(8, '2027-02-01')];
    expect(pickEvent(events, 8)).toBe(8);
    expect(pickEvent(events, 99)).toBe(3);
    expect(pickEvent(events, null)).toBe(3);
    expect(pickEvent([], 8)).toBeNull();
  });

  it('reads only positive whole numbers as ids', () => {
    expect(parseId('12')).toBe(12);
    for (const bad of [undefined, null, '', '0', '-3', '1.5', '12abc', ' 12', '99999999999999999999']) {
      expect(parseId(bad)).toBeNull();
    }
  });

  it('blocks an action the server cannot run now, then one without an event', () => {
    const offline = status({ state: 'NOT_CONFIGURED', availableActions: ['create-budget'] });
    expect(actionBlock(offline, 'suggest-themes', 4)).toBe('OFFLINE');
    expect(actionBlock(offline, 'suggest-themes', null)).toBe('OFFLINE');
    expect(actionBlock(offline, 'create-budget', null)).toBe('NO_EVENT');
    expect(actionBlock(offline, 'create-budget', 4)).toBeNull();
    expect(actionBlock(status(), 'suggest-themes', 4)).toBeNull();
  });

  it('marks fallback actions as working offline only when the model is not ready', () => {
    expect(worksOffline(status(), 'create-budget')).toBe(false);
    const quota = status({ state: 'QUOTA_USED', chatEnabled: false, availableActions: ['create-budget'] });
    expect(worksOffline(quota, 'create-budget')).toBe(true);
    expect(worksOffline(quota, 'suggest-themes')).toBe(false);
  });

  it('sends a trimmed message that is neither empty nor too long', () => {
    expect(cleanMessage('  Where do I start?  ')).toBe('Where do I start?');
    expect(cleanMessage('   ')).toBeNull();
    expect(cleanMessage('a'.repeat(AI_MESSAGE_MAX))).toHaveLength(AI_MESSAGE_MAX);
    expect(cleanMessage('a'.repeat(AI_MESSAGE_MAX + 1))).toBeNull();
  });

  it('treats an empty wish as none and refuses a wish that is too long', () => {
    expect(cleanNote('  pastel colours ')).toBe('pastel colours');
    expect(cleanNote('  ')).toBeNull();
    expect(cleanNote('a'.repeat(AI_NOTE_MAX + 1))).toBeUndefined();
  });

  it('adds an exchange to the thread without repeating messages', () => {
    const thread = [message(1), message(2, { role: 'ASSISTANT', source: 'AI' })];
    const exchange = {
      conversation: summary(5),
      question: message(3),
      answer: message(4, { role: 'ASSISTANT', source: 'AI' }),
      status: status(),
    };
    expect(appendExchange(thread, exchange).map((m) => m.id)).toEqual([1, 2, 3, 4]);
    expect(appendExchange([...thread, message(3)], exchange).map((m) => m.id)).toEqual([1, 2, 3, 4]);
  });

  it('swaps a message for its newer copy', () => {
    const updated = message(2, { content: 'Newer' });
    expect(replaceMessage([message(1), message(2)], updated).map((m) => m.content)).toEqual(['Message 1', 'Newer']);
  });

  it('puts the latest conversation first, once', () => {
    const list = [summary(1), summary(2), summary(3)];
    expect(upsertConversation(list, summary(2, 'Renamed')).map((c) => [c.id, c.title])).toEqual([
      [2, 'Renamed'],
      [1, 'Chat 1'],
      [3, 'Chat 3'],
    ]);
    expect(upsertConversation(list, summary(9)).map((c) => c.id)).toEqual([9, 1, 2, 3]);
  });
});

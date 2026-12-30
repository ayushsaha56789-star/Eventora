import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fail, ok, provideTestUi, testAuthResponse } from '../../../testing/test-providers';
import {
  AI_ACTIONS,
  AiConversationSummary,
  AiExchange,
  AiMessage,
  AiResult,
  AiStatus,
} from '../../core/api/ai.models';
import { PlannedEvent } from '../../core/api/api.models';
import { SESSION_STORAGE_KEY } from '../../core/auth/auth.service';
import { addDays, indiaToday } from '../../core/format/dates';
import { AssistantPage } from './assistant.page';

function plannedEvent(id: number, daysAhead: number, changes: Partial<PlannedEvent> = {}): PlannedEvent {
  return {
    id,
    title: `Event ${id}`,
    eventType: { code: 'wedding', name: 'Wedding', icon: 'heart' },
    customCategoryName: null,
    description: null,
    eventDate: addDays(indiaToday(), daysAhead),
    startTime: null,
    endTime: null,
    city: 'Pune',
    venueAddress: null,
    guestCount: 150,
    totalBudget: 500_000,
    status: 'PLANNING',
    myRole: 'OWNER',
    demo: false,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    ...changes,
  };
}

function aiStatus(changes: Partial<AiStatus> = {}): AiStatus {
  return {
    state: 'READY',
    chatEnabled: true,
    availableActions: [...AI_ACTIONS],
    dailyLimit: 20,
    remainingToday: 18,
    resetsAt: null,
    ...changes,
  };
}

/** Without the model, the server still answers the actions it can work out from its own data. */
const OFFLINE_ACTIONS = AI_ACTIONS.filter((a) => a !== 'plan-event' && a !== 'suggest-themes');

function summary(id: number, changes: Partial<AiConversationSummary> = {}): AiConversationSummary {
  return {
    id,
    title: `Chat ${id}`,
    event: { id: 1, title: 'Event 1' },
    messageCount: 2,
    lastMessageAt: '2026-12-20T10:00:00Z',
    ...changes,
  };
}

function message(id: number, changes: Partial<AiMessage> = {}): AiMessage {
  return {
    id,
    role: 'ASSISTANT',
    content: `Answer ${id}`,
    action: null,
    result: null,
    source: 'AI',
    createdAt: '2026-12-21T10:00:00Z',
    ...changes,
  };
}

function exchange(question: string, answer: Partial<AiMessage>, changes: Partial<AiExchange> = {}): AiExchange {
  return {
    conversation: summary(31, { title: question }),
    question: message(301, { role: 'USER', content: question, source: null }),
    answer: message(302, answer),
    status: aiStatus({ remainingToday: 17 }),
    ...changes,
  };
}

describe('AssistantPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AssistantPage>;

  /** Resources deliver their first value in a microtask, so wait a turn before rendering. */
  async function render(): Promise<HTMLElement> {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  /** Answers the three requests the page makes on load. */
  async function load(
    status: AiStatus,
    events: PlannedEvent[] = [plannedEvent(1, 30), plannedEvent(2, 60)],
    history: AiConversationSummary[] = [],
  ): Promise<HTMLElement> {
    http.expectOne('/api/ai/status').flush(ok(status));
    http.expectOne('/api/events').flush(ok(events));
    http.expectOne('/api/ai/conversations').flush(ok(history));
    return render();
  }

  /** Visible text with one space between elements (the compiler drops whitespace-only nodes). */
  function text(el: Element | null): string {
    if (!el) {
      return '';
    }
    const parts: string[] = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      parts.push(node.textContent ?? '');
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  }

  function toolButtons(root: HTMLElement): HTMLButtonElement[] {
    return Array.from(root.querySelectorAll<HTMLButtonElement>('[aria-labelledby="assistant-tools-title"] li button'));
  }

  function toolButton(root: HTMLElement, title: string): HTMLButtonElement {
    const button = toolButtons(root).find((b) => text(b).includes(title));
    if (!button) {
      throw new Error(`No quick tool called ${title}`);
    }
    return button;
  }

  function composer(root: HTMLElement): HTMLTextAreaElement {
    return root.querySelector('#assistant-message') as HTMLTextAreaElement;
  }

  function type(root: HTMLElement, value: string): void {
    const box = composer(root);
    box.value = value;
    box.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function pressEnter(root: HTMLElement): void {
    composer(root).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    fixture.detectChanges();
  }

  function thread(root: HTMLElement): HTMLElement {
    return root.querySelector('[role="log"]') as HTMLElement;
  }

  function historyPanel(root: HTMLElement): HTMLElement {
    return root.querySelector('[aria-labelledby="assistant-history-title"]') as HTMLElement;
  }

  function create(eventParam?: string): void {
    fixture = TestBed.createComponent(AssistantPage);
    if (eventParam !== undefined) {
      fixture.componentRef.setInput('event', eventParam);
    }
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.clear();
    const res = testAuthResponse({ role: 'CUSTOMER' });
    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ token: res.accessToken, expiresAt: res.expiresAt, user: res.user }),
    );
    TestBed.configureTestingModule({
      imports: [AssistantPage],
      providers: [provideTestUi(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('says plainly when the server has no assistant yet', async () => {
    create();
    http.expectOne('/api/ai/status').flush(fail('NOT_FOUND', 'No such endpoint'), { status: 404, statusText: 'Not Found' });
    http.expectOne('/api/events').flush(ok([]));
    http.expectOne('/api/ai/conversations').flush(fail('NOT_FOUND', 'No such endpoint'), { status: 404, statusText: 'Not Found' });
    const root = await render();

    expect(root.textContent).toContain("The AI assistant isn't available on this server yet");
    expect(root.querySelector('a[href="/app/events"]')).not.toBeNull();
    expect(root.querySelector('#assistant-message')).toBeNull();
    expect(root.textContent).not.toContain('New chat');
  });

  it('offers retry for other status errors', async () => {
    create();
    http.expectOne('/api/ai/status').flush(fail('INTERNAL_ERROR', 'Boom'), { status: 500, statusText: 'Server Error' });
    http.expectOne('/api/events').flush(ok([]));
    http.expectOne('/api/ai/conversations').flush(ok([]));
    const root = await render();

    const retry = Array.from(root.querySelectorAll('button')).find((b) => text(b) === 'Try again');
    expect(retry).toBeDefined();
    retry!.click();
    fixture.detectChanges();
    http.expectOne('/api/ai/status').flush(ok(aiStatus()));
    await render();
    expect(root.textContent).toContain('AI is on');
  });

  it('lists upcoming events, picks the one in the link and enables every tool when the AI is on', async () => {
    create('2');
    const root = await load(aiStatus(), [
      plannedEvent(1, 30),
      plannedEvent(2, 60),
      plannedEvent(3, -5),
      plannedEvent(4, 10, { status: 'CANCELLED' }),
    ]);

    expect(root.textContent).toContain('AI is on');
    expect(root.textContent).toContain('AI questions left today: 18');

    const select = root.querySelector('#assistant-event') as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual(['1', '2']);
    expect(select.value).toBe('2');

    const tools = toolButtons(root);
    expect(tools.length).toBe(6);
    expect(tools.every((b) => !b.disabled)).toBe(true);
    expect(root.textContent).not.toContain('Needs AI');
    expect(root.textContent).not.toContain('Works without AI');

    expect(composer(root).disabled).toBe(false);
    expect(root.textContent).toContain('What should I book first?');
    expect(root.textContent).toContain('your question with the last few messages of this conversation');
    expect(root.textContent).toContain('E-mail addresses and phone numbers are taken out first');
  });

  it('marks which tools work without the AI and turns free chat off', async () => {
    create();
    const root = await load(aiStatus({ state: 'NOT_CONFIGURED', chatEnabled: false, availableActions: OFFLINE_ACTIONS, remainingToday: null }));

    expect(root.textContent).toContain("AI isn't set up on this server, so free chat is off.");
    expect(toolButton(root, 'Plan my event').disabled).toBe(true);
    expect(text(toolButton(root, 'Plan my event'))).toContain('Needs AI');
    expect(toolButton(root, 'Suggest themes').disabled).toBe(true);
    expect(toolButton(root, 'Split my budget').disabled).toBe(false);
    expect(text(toolButton(root, 'Split my budget'))).toContain('Works without AI');

    expect(composer(root).disabled).toBe(true);
    expect(composer(root).placeholder).toBe('Free chat is off right now. Quick tools still work.');
    expect(root.textContent).not.toContain('What should I book first?');
  });

  it('sends a question, shows it while waiting and then shows the answer', async () => {
    create();
    const root = await load(aiStatus());

    type(root, '  What should I book first?  ');
    pressEnter(root);

    const req = http.expectOne('/api/ai/chat');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      message: 'What should I book first?',
      eventId: 1,
      conversationId: null,
      language: 'en',
    });
    expect(text(thread(root))).toContain('What should I book first? Thinking…');
    expect(composer(root).value).toBe('');

    req.flush(ok(exchange('What should I book first?', { content: 'Book the venue first.' })));
    fixture.detectChanges();

    const log = text(thread(root));
    expect(log).toContain('What should I book first?');
    expect(log).toContain('AI suggestion');
    expect(log).toContain('Book the venue first.');
    expect(log).not.toContain('Thinking…');
    expect(root.textContent).toContain('AI questions left today: 17');
    expect(text(historyPanel(root))).toContain('What should I book first?');

    // The next question continues the same conversation.
    type(root, 'And then?');
    pressEnter(root);
    const next = http.expectOne('/api/ai/chat');
    expect(next.request.body.conversationId).toBe(31);
    next.flush(ok(exchange('And then?', { id: 304, content: 'The caterer.' }, { question: message(303, { role: 'USER', content: 'And then?' }) })));
    fixture.detectChanges();
    expect(text(thread(root))).toContain('The caterer.');
    expect(historyPanel(root).querySelectorAll('li').length).toBe(1);
  });

  it('keeps the question and checks the status again when the quota is used up', async () => {
    create();
    const root = await load(aiStatus());

    type(root, 'How can I save money?');
    pressEnter(root);
    http
      .expectOne('/api/ai/chat')
      .flush(fail('AI_QUOTA_EXCEEDED', 'Quota used'), { status: 429, statusText: 'Too Many Requests' });
    fixture.detectChanges();

    expect(root.textContent).toContain("You've used today's AI questions. Try again tomorrow.");
    expect(composer(root).value).toBe('How can I save money?');
    expect(text(thread(root))).not.toContain('How can I save money?');

    http
      .expectOne('/api/ai/status')
      .flush(ok(aiStatus({ state: 'QUOTA_USED', chatEnabled: false, availableActions: OFFLINE_ACTIONS, remainingToday: 0 })));
    await render();
    expect(root.textContent).toContain("You've used today's AI questions, so free chat is off for now.");
    expect(composer(root).disabled).toBe(true);
  });

  it('keeps the question when the AI is busy or too slow, and checks the status again', async () => {
    create();
    const root = await load(aiStatus());

    type(root, 'Which caterer?');
    pressEnter(root);
    http.expectOne('/api/ai/chat').flush(fail('AI_TIMEOUT', 'Slow'), { status: 504, statusText: 'Gateway Timeout' });
    fixture.detectChanges();
    expect(root.textContent).toContain('The AI took too long to answer. Please try again.');
    expect(composer(root).value).toBe('Which caterer?');
    http.expectOne('/api/ai/status').flush(ok(aiStatus({ remainingToday: 17 })));
    await render();
    expect(root.textContent).toContain('AI questions left today: 17');

    pressEnter(root);
    http.expectOne('/api/ai/chat').flush(fail('AI_BUSY', 'Busy'), { status: 503, statusText: 'Service Unavailable' });
    fixture.detectChanges();
    expect(root.textContent).toContain('Many people are asking the AI right now. Please try again in a few seconds.');
    expect(composer(root).value).toBe('Which caterer?');
    http.expectOne('/api/ai/status').flush(ok(aiStatus({ remainingToday: 17 })));
    await render();

    pressEnter(root);
    http
      .expectOne('/api/ai/chat')
      .flush(fail('AI_IN_PROGRESS', 'Wait'), { status: 429, statusText: 'Too Many Requests' });
    fixture.detectChanges();
    expect(root.textContent).toContain('Your last question is still being answered.');
    http.expectOne('/api/ai/status').flush(ok(aiStatus({ remainingToday: 17 })));
    await render();
    expect(composer(root).disabled).toBe(false);
  });

  it('runs a quick tool on the picked event with the note and labels a built-in answer', async () => {
    create();
    const root = await load(aiStatus({ state: 'UNAVAILABLE', chatEnabled: false, availableActions: OFFLINE_ACTIONS }));

    const note = root.querySelector('#assistant-note') as HTMLInputElement;
    note.value = ' pastel colours ';
    note.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    toolButton(root, 'Split my budget').click();
    fixture.detectChanges();

    const req = http.expectOne('/api/ai/actions/create-budget');
    expect(req.request.body).toEqual({ eventId: 1, conversationId: null, note: 'pastel colours', language: 'en' });
    expect(toolButtons(root).every((b) => b.disabled)).toBe(true);

    const result: AiResult = {
      kind: 'BUDGET',
      suggestion: { totalBudget: 500_000, sample: true, rows: [{ name: 'Venue', service: null, percent: 40, amount: 200_000, essential: true }] },
      notes: [],
    };
    req.flush(
      ok(
        exchange(
          'Split my budget',
          { content: 'Here is a usual split.', action: 'create-budget', source: 'FALLBACK', result },
          { question: message(301, { role: 'USER', content: 'Split my budget', action: 'create-budget', source: null }) },
        ),
      ),
    );
    fixture.detectChanges();

    const log = text(thread(root));
    expect(log).toContain('Built-in suggestion (AI is off)');
    expect(log).toContain('Sample split based on usual shares. Not a quote.');
    expect(thread(root).querySelector('a[href="/app/events/1/budget"]')).not.toBeNull();
  });

  it('blocks quick tools while the note is too long', async () => {
    create();
    const root = await load(aiStatus());

    const note = root.querySelector('#assistant-note') as HTMLInputElement;
    note.value = 'x'.repeat(301);
    note.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(root.textContent).toContain('Use 300 characters or fewer.');
    expect(toolButtons(root).every((b) => b.disabled)).toBe(true);
  });

  it('opens a past chat with its messages and its own event', async () => {
    create();
    const root = await load(aiStatus(), undefined, [summary(5, { title: 'Wedding plan', event: { id: 2, title: 'Event 2' } })]);

    const open = historyPanel(root).querySelector('li button') as HTMLButtonElement;
    expect(text(open)).toContain('Wedding plan');
    open.click();
    fixture.detectChanges();
    expect(text(thread(root))).toContain('Loading this chat…');

    http.expectOne('/api/ai/conversations/5').flush(
      ok({
        conversation: summary(5, { title: 'Wedding plan', event: { id: 2, title: 'Event 2' } }),
        messages: [message(51, { role: 'USER', content: 'Plan it', source: null }), message(52, { content: 'Start early.' })],
      }),
    );
    fixture.detectChanges();

    expect(text(thread(root))).toContain('Plan it');
    expect(text(thread(root))).toContain('Start early.');
    expect(root.textContent).toContain('This chat is about Event 2.');
    expect(root.querySelector('#assistant-event')).toBeNull();
    expect(open.getAttribute('aria-current')).toBe('true');

    // A tool now works on the chat's event, not the one picked for new chats.
    toolButton(root, 'Explain my budget').click();
    const req = http.expectOne('/api/ai/actions/explain-budget');
    expect(req.request.body).toEqual({ eventId: 2, conversationId: 5, note: null, language: 'en' });
    req.flush(fail('AI_UNAVAILABLE', 'Down'), { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    http.expectOne('/api/ai/status').flush(ok(aiStatus()));
    await render();
    expect(root.textContent).toContain("The AI can't be reached right now. Please try again in a few minutes.");

    // New chat goes back to picking an event.
    (Array.from(root.querySelectorAll('button')).find((b) => text(b) === 'New chat') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(root.querySelector('#assistant-event')).not.toBeNull();
    expect(text(thread(root))).toContain('Ask anything about your event');
  });

  it('deletes a past chat after confirming', async () => {
    create();
    const root = await load(aiStatus(), undefined, [summary(5, { title: 'Wedding plan' })]);

    const trash = historyPanel(root).querySelector('[aria-label="Delete chat: Wedding plan"]') as HTMLButtonElement;
    trash.click();
    fixture.detectChanges();
    http.expectNone('/api/ai/conversations/5');

    const confirm = Array.from(historyPanel(root).querySelectorAll('button')).find((b) => text(b) === 'Delete') as HTMLButtonElement;
    confirm.click();
    const req = http.expectOne('/api/ai/conversations/5');
    expect(req.request.method).toBe('DELETE');
    req.flush(ok(null));
    fixture.detectChanges();

    expect(text(historyPanel(root))).toContain('Your chats will show up here.');
  });

  it('can cancel deleting a past chat', async () => {
    create();
    const root = await load(aiStatus(), undefined, [summary(5, { title: 'Wedding plan' })]);

    (historyPanel(root).querySelector('[aria-label="Delete chat: Wedding plan"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    (historyPanel(root).querySelector('[aria-label="Cancel"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(historyPanel(root).querySelector('[aria-label="Delete chat: Wedding plan"]')).not.toBeNull();
    expect(text(historyPanel(root))).toContain('Wedding plan');
  });

  it('asks for an event before the quick tools can run', async () => {
    create();
    const root = await load(aiStatus(), [plannedEvent(9, -10), plannedEvent(10, 20, { status: 'COMPLETED' })]);

    expect(root.textContent).toContain('you have no upcoming events yet');
    const createLink = root.querySelector('a[href^="/app/events/new"]') as HTMLAnchorElement;
    expect(createLink.getAttribute('href')).toBe('/app/events/new?returnUrl=%2Fapp%2Fassistant');
    expect(toolButtons(root).every((b) => b.disabled)).toBe(true);
    // General questions still work without an event.
    expect(composer(root).disabled).toBe(false);
  });
});

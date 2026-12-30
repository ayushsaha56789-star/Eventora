import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Observable, Subscription, finalize } from 'rxjs';
import { AiApi } from '../../core/api/ai-api';
import {
  AI_MESSAGE_MAX,
  AI_NOTE_MAX,
  AiAction,
  AiConversationSummary,
  AiExchange,
  AiMessage,
  AiStatus,
} from '../../core/api/ai.models';
import { ApiError, toApiError } from '../../core/api/api-error';
import { PlannedEvent } from '../../core/api/api.models';
import { EventApi } from '../../core/api/eventora-api';
import { indiaToday } from '../../core/format/dates';
import { LanguageService } from '../../core/i18n/language.service';
import { NoticeService } from '../../core/notice/notice.service';
import { EvDatePipe, EvDateTimePipe } from '../../shared/pipes/date-time.pipes';
import { EmptyState, ErrorState, FormAlert } from '../../shared/ui/status-blocks';
import { DashboardHeading } from '../dashboard/dashboard-heading';
import {
  ACTION_META,
  ActionBlock,
  ActionMeta,
  STARTER_PROMPTS,
  actionBlock,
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
import { AssistantResult } from './assistant-result';

type Sending = AiAction | 'chat';

/**
 * The AI event assistant (`/app/assistant`, `?event=<id>` picks the event). Quick actions work on
 * one of the customer's events; free chat needs the model. Without a key or once the day's quota is
 * used, the server still answers the actions that have a built-in fallback, and the page says which.
 * Nothing here is shown as an answer until the server has sent it back.
 */
@Component({
  selector: 'ev-assistant-page',
  imports: [
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    EvDatePipe,
    EvDateTimePipe,
    DashboardHeading,
    EmptyState,
    ErrorState,
    FormAlert,
    AssistantResult,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './assistant.page.html',
})
export class AssistantPage {
  private readonly ai = inject(AiApi);
  private readonly eventApi = inject(EventApi);
  private readonly language = inject(LanguageService);
  private readonly notices = inject(NoticeService);
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(Injector);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.threadSub?.unsubscribe());
  }

  /** Query parameter: the event to help with first. */
  readonly event = input<string>();

  protected readonly actions = ACTION_META;
  protected readonly starters = STARTER_PROMPTS;
  protected readonly messageMax = AI_MESSAGE_MAX;
  protected readonly noteMax = AI_NOTE_MAX;
  private readonly today = indiaToday();

  // ---- Status ----

  protected readonly statusRes = rxResource({ stream: () => this.ai.status() });
  /** The latest status: from the status call, then from each answer (which carries the quota left). */
  protected readonly status = linkedSignal<AiStatus | null>(() =>
    this.statusRes.hasValue() ? this.statusRes.value() : null,
  );
  protected readonly statusError = computed(() => (this.statusRes.error() ? toApiError(this.statusRes.error()) : null));

  // ---- Events ----

  protected readonly eventsRes = rxResource({ stream: () => this.eventApi.list() });
  private readonly allEvents = computed<PlannedEvent[]>(() => (this.eventsRes.hasValue() ? this.eventsRes.value() : []));
  protected readonly events = computed(() => assistantEvents(this.allEvents(), this.today));
  protected readonly eventsError = computed(() => (this.eventsRes.error() ? toApiError(this.eventsRes.error()) : null));
  protected readonly selectedEventId = linkedSignal(() => pickEvent(this.events(), parseId(this.event())));

  // ---- History ----

  protected readonly historyRes = rxResource({ stream: () => this.ai.conversations() });
  protected readonly history = linkedSignal<AiConversationSummary[]>(() =>
    this.historyRes.hasValue() ? this.historyRes.value() : [],
  );
  protected readonly confirmingDelete = signal<number | null>(null);
  protected readonly deleting = signal<number | null>(null);
  protected readonly historyError = signal<ApiError | null>(null);

  // ---- Thread ----

  /** The open conversation; null for a new chat. */
  protected readonly conversation = signal<AiConversationSummary | null>(null);
  protected readonly messages = signal<AiMessage[]>([]);
  protected readonly threadLoading = signal(false);
  protected readonly threadError = signal<ApiError | null>(null);
  private threadSub: Subscription | undefined;

  /** An open conversation keeps its own event; a new chat uses the picked one. */
  protected readonly threadEventId = computed(() => {
    const c = this.conversation();
    return c ? (c.event?.id ?? null) : this.selectedEventId();
  });
  protected readonly threadEvent = computed(() => {
    const id = this.threadEventId();
    return id === null ? null : (this.allEvents().find((e) => e.id === id) ?? null);
  });
  protected readonly canEdit = computed(() => {
    const e = this.threadEvent();
    return e !== null && e.myRole !== 'VIEWER';
  });

  // ---- Composer ----

  protected readonly draft = signal('');
  protected readonly note = signal('');
  protected readonly sending = signal<Sending | null>(null);
  /** The question on its way, shown until the server answers. */
  protected readonly pendingText = signal<string | null>(null);
  protected readonly sendError = signal<ApiError | null>(null);
  protected readonly draftReady = computed(() => cleanMessage(this.draft()) !== null);
  protected readonly noteTooLong = computed(() => cleanNote(this.note()) === undefined);
  protected readonly busy = computed(() => this.sending() !== null || this.threadLoading());

  private readonly composer = viewChild<ElementRef<HTMLTextAreaElement>>('composer');
  private readonly threadEnd = viewChild<ElementRef<HTMLElement>>('threadEnd');

  protected blockOf(status: AiStatus, action: AiAction): ActionBlock | null {
    return actionBlock(status, action, this.threadEventId());
  }

  protected offline(status: AiStatus, action: AiAction): boolean {
    return worksOffline(status, action);
  }

  protected selectEvent(value: string): void {
    this.selectedEventId.set(parseId(value));
  }

  protected useStarter(key: string): void {
    this.draft.set(this.translate.instant(`assistant.starters.${key}`) as string);
    this.composer()?.nativeElement.focus();
  }

  protected onComposerKeydown(e: KeyboardEvent): void {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      this.send();
    }
  }

  protected send(): void {
    const text = cleanMessage(this.draft());
    if (text === null || !this.status()?.chatEnabled || this.busy()) {
      return;
    }
    this.draft.set('');
    this.exchange('chat', text, () =>
      this.ai.chat({
        message: text,
        eventId: this.threadEventId(),
        conversationId: this.conversation()?.id ?? null,
        language: this.language.current(),
      }),
    );
  }

  protected runAction(meta: ActionMeta): void {
    const status = this.status();
    const eventId = this.threadEventId();
    const note = cleanNote(this.note());
    if (!status || eventId === null || note === undefined || this.busy() || this.blockOf(status, meta.action) !== null) {
      return;
    }
    const label = this.translate.instant(`assistant.actions.${meta.key}.title`) as string;
    this.exchange(meta.action, label, () =>
      this.ai.runAction(meta.action, {
        eventId,
        conversationId: this.conversation()?.id ?? null,
        note,
        language: this.language.current(),
      }),
    );
  }

  protected newChat(): void {
    if (this.sending() !== null) {
      return;
    }
    this.threadSub?.unsubscribe();
    this.conversation.set(null);
    this.messages.set([]);
    this.threadError.set(null);
    this.sendError.set(null);
  }

  protected openConversation(c: AiConversationSummary, force = false): void {
    if (this.sending() !== null || (!force && this.conversation()?.id === c.id && !this.threadError())) {
      return;
    }
    this.threadSub?.unsubscribe();
    this.conversation.set(c);
    this.messages.set([]);
    this.threadError.set(null);
    this.sendError.set(null);
    this.threadLoading.set(true);
    this.threadSub = this.ai
      .conversation(c.id)
      .pipe(finalize(() => this.threadLoading.set(false)))
      .subscribe({
        next: (conv) => {
          this.conversation.set(conv.conversation);
          this.messages.set(conv.messages);
          this.scrollToEnd();
        },
        error: (err: unknown) => this.threadError.set(toApiError(err)),
      });
  }

  protected deleteConversation(c: AiConversationSummary): void {
    if (this.deleting() !== null || this.sending() !== null) {
      return;
    }
    this.deleting.set(c.id);
    this.historyError.set(null);
    this.ai
      .deleteConversation(c.id)
      .pipe(finalize(() => this.deleting.set(null)))
      .subscribe({
        next: () => {
          this.confirmingDelete.set(null);
          this.history.update((list) => list.filter((x) => x.id !== c.id));
          if (this.conversation()?.id === c.id) {
            this.newChat();
          }
          this.notices.show({ tone: 'success', key: 'assistant.history.deleted' });
        },
        error: (err: unknown) => this.historyError.set(toApiError(err)),
      });
  }

  protected messageUpdated(m: AiMessage): void {
    this.messages.update((list) => replaceMessage(list, m));
  }

  protected checklistAdded(count: number): void {
    this.notices.show({ tone: 'success', key: 'assistant.result.addedNotice', params: { count } });
  }

  private exchange(kind: Sending, question: string, call: () => Observable<AiExchange>): void {
    this.sending.set(kind);
    this.pendingText.set(question);
    this.sendError.set(null);
    this.scrollToEnd();
    call()
      .pipe(
        finalize(() => {
          this.sending.set(null);
          this.pendingText.set(null);
        }),
      )
      .subscribe({
        next: (ex) => {
          this.conversation.set(ex.conversation);
          this.messages.update((list) => appendExchange(list, ex));
          this.history.update((list) => upsertConversation(list, ex.conversation));
          this.status.set(ex.status);
          this.scrollToEnd();
        },
        error: (err: unknown) => {
          const error = toApiError(err);
          this.sendError.set(error);
          if (kind === 'chat' && this.draft() === '') {
            this.draft.set(question);
          }
          // The quota or the model may have changed under us (an answer that timed out or
          // couldn't be used still counts), so ask again what still works.
          if (error.status === 429 || error.status >= 500) {
            this.statusRes.reload();
          }
        },
      });
  }

  private scrollToEnd(): void {
    afterNextRender(
      () => {
        const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
        this.threadEnd()?.nativeElement.scrollIntoView?.({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
      },
      { injector: this.injector },
    );
  }
}

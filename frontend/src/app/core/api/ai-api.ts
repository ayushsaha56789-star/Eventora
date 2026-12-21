import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from './api-client';
import {
  AiAction,
  AiActionRequest,
  AiApplyResult,
  AiChatRequest,
  AiConversation,
  AiConversationSummary,
  AiExchange,
  AiStatus,
} from './ai.models';

/** The AI assistant (Phase 6). Every call goes to the backend; the model's key stays there. */
@Injectable({ providedIn: 'root' })
export class AiApi {
  private readonly api = inject(ApiClient);

  status(): Observable<AiStatus> {
    return this.api.get<AiStatus>('/ai/status');
  }

  chat(request: AiChatRequest): Observable<AiExchange> {
    return this.api.post<AiExchange>('/ai/chat', request);
  }

  runAction(action: AiAction, request: AiActionRequest): Observable<AiExchange> {
    return this.api.post<AiExchange>(`/ai/actions/${action}`, request);
  }

  conversations(): Observable<AiConversationSummary[]> {
    return this.api.get<AiConversationSummary[]>('/ai/conversations');
  }

  conversation(id: number): Observable<AiConversation> {
    return this.api.get<AiConversation>(`/ai/conversations/${id}`);
  }

  deleteConversation(id: number): Observable<unknown> {
    return this.api.delete<unknown>(`/ai/conversations/${id}`);
  }

  /** Adds a CHECKLIST result's items to its event's checklist, once. */
  applyChecklist(messageId: number): Observable<AiApplyResult> {
    return this.api.post<AiApplyResult>(`/ai/messages/${messageId}/apply`, null);
  }
}

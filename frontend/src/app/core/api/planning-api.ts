import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, from, map, switchMap, throwError } from 'rxjs';
import { ApiClient } from './api-client';
import { toApiError } from './api-error';
import {
  Budget,
  BudgetPlanRequest,
  BudgetSuggestion,
  Checklist,
  ChecklistTask,
  Expense,
  ExpenseRequest,
  Guest,
  GuestList,
  GuestRequest,
  HostReplyRequest,
  Invitation,
  InvitationRequest,
  RsvpPage,
  RsvpReplyRequest,
  RsvpSummary,
  SuggestedTasksResult,
  TaskRequest,
} from './planning.models';

/**
 * Downloads a file the API sends as an attachment (CSV, .ics). The request goes through
 * HttpClient so the auth interceptor adds the token, which a plain link could not do.
 */
@Injectable({ providedIn: 'root' })
export class FileDownloader {
  private readonly http = inject(HttpClient);
  private readonly api = inject(ApiClient);
  private readonly document = inject(DOCUMENT);

  /** Emits the saved file name once the browser has been handed the file. */
  download(path: string, fallbackName: string): Observable<string> {
    const url = `${this.api.baseUrl}${path}`;
    return this.http.get(url, { responseType: 'blob', observe: 'response' }).pipe(
      map((res) => this.save(res, fallbackName)),
      catchError((err: unknown) => from(blobErrorToJson(err)).pipe(switchMap((e) => throwError(() => toApiError(e))))),
    );
  }

  private save(res: HttpResponse<Blob>, fallbackName: string): string {
    const name = fileNameOf(res.headers.get('Content-Disposition')) ?? fallbackName;
    const blob = res.body ?? new Blob([]);
    const href = URL.createObjectURL(blob);
    const link = this.document.createElement('a');
    link.href = href;
    link.download = name;
    link.rel = 'noopener';
    this.document.body.appendChild(link);
    link.click();
    link.remove();
    // Give the browser a moment to start the download before the URL is released.
    setTimeout(() => URL.revokeObjectURL(href), 1000);
    return name;
  }
}

/** `attachment; filename="eventora-budget-7.csv"` → `eventora-budget-7.csv`. */
export function fileNameOf(disposition: string | null): string | null {
  if (!disposition) {
    return null;
  }
  const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition);
  if (!m) {
    return null;
  }
  try {
    return decodeURIComponent(m[1]).replace(/[\\/]/g, '_');
  } catch {
    return m[1].replace(/[\\/]/g, '_');
  }
}

/** A failed blob request carries its JSON error body as a Blob; read it so the error is typed. */
async function blobErrorToJson(err: unknown): Promise<unknown> {
  if (err instanceof HttpErrorResponse && err.error instanceof Blob) {
    try {
      const body: unknown = JSON.parse(await err.error.text());
      return new HttpErrorResponse({
        error: body,
        headers: err.headers,
        status: err.status,
        statusText: err.statusText,
        url: err.url ?? undefined,
      });
    } catch {
      return err;
    }
  }
  return err;
}

/** An event's budget plan, expenses, the sample split and the CSV export. */
@Injectable({ providedIn: 'root' })
export class BudgetApi {
  private readonly api = inject(ApiClient);
  private readonly files = inject(FileDownloader);

  get(eventId: number): Observable<Budget> {
    return this.api.get<Budget>(`/events/${eventId}/budget`);
  }

  /** Replaces the total and the categories; returns the recalculated budget. */
  savePlan(eventId: number, plan: BudgetPlanRequest): Observable<Budget> {
    return this.api.put<Budget>(`/events/${eventId}/budget`, plan);
  }

  suggestion(eventId: number): Observable<BudgetSuggestion> {
    return this.api.get<BudgetSuggestion>(`/events/${eventId}/budget/suggestion`);
  }

  exportCsv(eventId: number): Observable<string> {
    return this.files.download(`/events/${eventId}/budget/export.csv`, `eventora-budget-${eventId}.csv`);
  }

  addExpense(eventId: number, expense: ExpenseRequest): Observable<Expense> {
    return this.api.post<Expense>(`/events/${eventId}/expenses`, expense);
  }

  updateExpense(eventId: number, expenseId: number, expense: ExpenseRequest): Observable<Expense> {
    return this.api.put<Expense>(`/events/${eventId}/expenses/${expenseId}`, expense);
  }

  deleteExpense(eventId: number, expenseId: number): Observable<unknown> {
    return this.api.delete<unknown>(`/events/${eventId}/expenses/${expenseId}`);
  }
}

/** An event's planning checklist and its calendar file. */
@Injectable({ providedIn: 'root' })
export class ChecklistApi {
  private readonly api = inject(ApiClient);
  private readonly files = inject(FileDownloader);

  list(eventId: number): Observable<Checklist> {
    return this.api.get<Checklist>(`/events/${eventId}/tasks`);
  }

  add(eventId: number, task: TaskRequest): Observable<ChecklistTask> {
    return this.api.post<ChecklistTask>(`/events/${eventId}/tasks`, task);
  }

  /** Adds the usual tasks for the event type that are not on the list yet. */
  addSuggested(eventId: number): Observable<SuggestedTasksResult> {
    return this.api.post<SuggestedTasksResult>(`/events/${eventId}/tasks/suggested`, null);
  }

  update(eventId: number, taskId: number, task: TaskRequest): Observable<ChecklistTask> {
    return this.api.put<ChecklistTask>(`/events/${eventId}/tasks/${taskId}`, task);
  }

  setDone(eventId: number, taskId: number, done: boolean): Observable<ChecklistTask> {
    return this.api.put<ChecklistTask>(`/events/${eventId}/tasks/${taskId}/done`, { done });
  }

  delete(eventId: number, taskId: number): Observable<unknown> {
    return this.api.delete<unknown>(`/events/${eventId}/tasks/${taskId}`);
  }

  /** The event, its confirmed bookings and open tasks with due dates as an .ics file. */
  downloadCalendar(eventId: number): Observable<string> {
    return this.files.download(`/events/${eventId}/calendar.ics`, `eventora-event-${eventId}.ics`);
  }
}

/** The guest list, replies recorded by the host, private RSVP links and the invitation. */
@Injectable({ providedIn: 'root' })
export class GuestApi {
  private readonly api = inject(ApiClient);

  list(eventId: number): Observable<GuestList> {
    return this.api.get<GuestList>(`/events/${eventId}/guests`);
  }

  summary(eventId: number): Observable<RsvpSummary> {
    return this.api.get<RsvpSummary>(`/events/${eventId}/guests/summary`);
  }

  add(eventId: number, guest: GuestRequest): Observable<Guest> {
    return this.api.post<Guest>(`/events/${eventId}/guests`, guest);
  }

  /** All or none: an error names the line as `guests[i].field`. */
  addAll(eventId: number, guests: GuestRequest[]): Observable<GuestList> {
    return this.api.post<GuestList>(`/events/${eventId}/guests/bulk`, { guests });
  }

  update(eventId: number, guestId: number, guest: GuestRequest): Observable<Guest> {
    return this.api.put<Guest>(`/events/${eventId}/guests/${guestId}`, guest);
  }

  delete(eventId: number, guestId: number): Observable<unknown> {
    return this.api.delete<unknown>(`/events/${eventId}/guests/${guestId}`);
  }

  /** Replaces the guest's private link; the old one stops working. */
  newLink(eventId: number, guestId: number): Observable<Guest> {
    return this.api.post<Guest>(`/events/${eventId}/guests/${guestId}/new-link`, null);
  }

  recordReply(eventId: number, guestId: number, reply: HostReplyRequest): Observable<Guest> {
    return this.api.put<Guest>(`/events/${eventId}/guests/${guestId}/rsvp`, reply);
  }

  /** Marks the invitation as sent (the first time is kept) or not sent. */
  setInvited(eventId: number, guestId: number, invited: boolean): Observable<Guest> {
    return this.api.put<Guest>(`/events/${eventId}/guests/${guestId}/invited`, { invited });
  }

  invitation(eventId: number): Observable<Invitation> {
    return this.api.get<Invitation>(`/events/${eventId}/invitation`);
  }

  saveInvitation(eventId: number, invitation: InvitationRequest): Observable<Invitation> {
    return this.api.put<Invitation>(`/events/${eventId}/invitation`, invitation);
  }
}

/** The public RSVP page: no account needed, the private link code is the key. */
@Injectable({ providedIn: 'root' })
export class RsvpApi {
  private readonly api = inject(ApiClient);

  view(token: string): Observable<RsvpPage> {
    return this.api.get<RsvpPage>(`/rsvp/${encodeURIComponent(token)}`);
  }

  reply(token: string, reply: RsvpReplyRequest): Observable<RsvpPage> {
    return this.api.post<RsvpPage>(`/rsvp/${encodeURIComponent(token)}`, reply);
  }

  /** A plain link (the file needs no sign-in), labelled in the guest's language. */
  calendarUrl(token: string, lang: string): string {
    return `${this.api.baseUrl}/rsvp/${encodeURIComponent(token)}/calendar.ics?lang=${encodeURIComponent(lang)}`;
  }
}

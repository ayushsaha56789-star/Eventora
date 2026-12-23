import type { APIRequestContext, APIResponse } from '@playwright/test';

/**
 * Thin helpers over the real API, for setting up data a test needs but is not about.
 * Every call goes through the same server the browser uses, with the caller's own token.
 */

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export async function data<T>(response: APIResponse): Promise<T> {
  const body = await response.json();
  if (!response.ok() || body?.success === false) {
    throw new Error(`${response.url()} answered ${response.status()}: ${JSON.stringify(body)}`);
  }
  return body.data as T;
}

/** The error code of a refused call (`errors.<CODE>` in the frontend). */
export async function errorCode(response: APIResponse): Promise<string | undefined> {
  const body = await response.json().catch(() => null);
  return body?.error?.code ?? body?.code ?? body?.errorCode;
}

export interface NewEvent {
  title: string;
  eventDate: string;
  startTime?: string;
  endTime?: string;
  city?: string;
  guestCount?: number;
}

export async function createEvent(request: APIRequestContext, token: string, event: NewEvent): Promise<{ id: number }> {
  return data<{ id: number }>(
    await request.post('/api/events', {
      headers: bearer(token),
      data: {
        title: event.title,
        eventType: 'birthday',
        customCategoryName: null,
        description: null,
        eventDate: event.eventDate,
        startTime: event.startTime ?? null,
        endTime: event.endTime ?? null,
        city: event.city ?? 'Pune',
        venueAddress: null,
        guestCount: event.guestCount ?? 40,
        totalBudget: null,
      },
    }),
  );
}

export function requestBooking(
  request: APIRequestContext,
  token: string,
  booking: { eventId: number; vendorSlug: string; packageId?: number },
): Promise<APIResponse> {
  return request.post('/api/bookings', { headers: bearer(token), data: booking });
}

/** The booking's id from a create or action answer (a booking, or a detail with one inside). */
export async function bookingId(response: APIResponse): Promise<number> {
  const body = await data<{ id?: number; booking?: { id: number } }>(response);
  const id = body.id ?? body.booking?.id;
  if (typeof id !== 'number') throw new Error(`No booking id in ${JSON.stringify(body)}`);
  return id;
}

export function bookingAction(
  request: APIRequestContext,
  token: string,
  id: number,
  action: 'accept' | 'confirm',
): Promise<APIResponse> {
  return request.post(`/api/bookings/${id}/${action}`, { headers: bearer(token) });
}

export function getBooking(request: APIRequestContext, token: string, id: number): Promise<APIResponse> {
  return request.get(`/api/bookings/${id}`, { headers: bearer(token) });
}

import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';
import { ApiClient } from './api-client';
import {
  AdminStats,
  AppNotification,
  Booking,
  BookingDetail,
  BookingHistoryEntry,
  BookingListParams,
  BookingMessage,
  ComparedPackage,
  CreateBookingRequest,
  EventCategory,
  EventCategoryDetail,
  EventGroup,
  EventOverview,
  EventRequest,
  Favourite,
  FavouriteStatus,
  HomeFeed,
  MapBox,
  Page,
  PlannedEvent,
  QuotationRequest,
  RecordPaymentRequest,
  RefundRequest,
  UpdateProfileRequest,
  UserProfile,
  VendorAvailability,
  VendorCard,
  VendorCategory,
  VendorDashboard,
  VendorDetail,
  VendorMap,
  VendorMapFilters,
  VendorSearchParams,
} from './api.models';

/** Public catalogue: home feed and categories. */
@Injectable({ providedIn: 'root' })
export class CatalogApi {
  private readonly api = inject(ApiClient);
  private vendorCategories$?: Observable<VendorCategory[]>;
  private eventCategories$?: Observable<EventCategory[]>;

  home(): Observable<HomeFeed> {
    return this.api.get<HomeFeed>('/home');
  }

  /** All event categories (cached: they change only with a deployment). */
  eventCategories(): Observable<EventCategory[]> {
    this.eventCategories$ ??= this.api
      .get<EventCategory[]>('/categories/events')
      .pipe(shareReplay({ bufferSize: 1, refCount: false }));
    return this.eventCategories$;
  }

  eventCategoriesByGroup(group: EventGroup): Observable<EventCategory[]> {
    return this.api.get<EventCategory[]>('/categories/events', { group });
  }

  eventCategory(code: string): Observable<EventCategoryDetail> {
    return this.api.get<EventCategoryDetail>(`/categories/events/${encodeURIComponent(code)}`);
  }

  /** All vendor service categories (cached). */
  vendorCategories(): Observable<VendorCategory[]> {
    this.vendorCategories$ ??= this.api
      .get<VendorCategory[]>('/categories/vendors')
      .pipe(shareReplay({ bufferSize: 1, refCount: false }));
    return this.vendorCategories$;
  }
}

/** Vendor directory and the signed-in vendor's own summary. */
@Injectable({ providedIn: 'root' })
export class VendorApi {
  private readonly api = inject(ApiClient);

  search(params: VendorSearchParams): Observable<Page<VendorCard>> {
    return this.api.get<Page<VendorCard>>('/vendors', { ...params });
  }

  detail(slug: string): Observable<VendorDetail> {
    return this.api.get<VendorDetail>(`/vendors/${encodeURIComponent(slug)}`);
  }

  /** Vendors matching the filters whose shown location is inside the area. */
  map(filters: VendorMapFilters, box: MapBox): Observable<VendorMap> {
    const bbox = [box.west, box.south, box.east, box.north].map((n) => n.toFixed(4)).join(',');
    return this.api.get<VendorMap>('/vendors/map', { ...filters, bbox });
  }

  myDashboard(): Observable<VendorDashboard> {
    return this.api.get<VendorDashboard>('/vendors/me');
  }

  /**
   * Busy days between two `YYYY-MM-DD` dates (at most 92 days apart). Days that aren't listed are
   * free as far as Eventora knows; the vendor still has to accept a request.
   */
  availability(slug: string, from: string, to: string): Observable<VendorAvailability> {
    return this.api.get<VendorAvailability>(`/vendors/${encodeURIComponent(slug)}/availability`, { from, to });
  }
}

/** Packages across vendors. */
@Injectable({ providedIn: 'root' })
export class PackageApi {
  private readonly api = inject(ApiClient);

  /** 1–3 package ids; the result keeps the requested order. */
  compare(ids: readonly number[]): Observable<ComparedPackage[]> {
    return this.api.get<ComparedPackage[]>('/packages/compare', { ids: ids.join(',') });
  }
}

/** The signed-in customer's saved vendors. */
@Injectable({ providedIn: 'root' })
export class FavouriteApi {
  private readonly api = inject(ApiClient);

  /** Newest first. */
  list(): Observable<Favourite[]> {
    return this.api.get<Favourite[]>('/favourites');
  }

  /** Idempotent. */
  add(slug: string): Observable<FavouriteStatus> {
    return this.api.put<FavouriteStatus>(`/favourites/${encodeURIComponent(slug)}`);
  }

  /** Idempotent. */
  remove(slug: string): Observable<FavouriteStatus> {
    return this.api.delete<FavouriteStatus>(`/favourites/${encodeURIComponent(slug)}`);
  }
}

/** The signed-in user's profile. */
@Injectable({ providedIn: 'root' })
export class UserApi {
  private readonly api = inject(ApiClient);

  profile(): Observable<UserProfile> {
    return this.api.get<UserProfile>('/users/me');
  }

  update(changes: UpdateProfileRequest): Observable<UserProfile> {
    return this.api.patch<UserProfile>('/users/me', changes);
  }
}

/** Admin-only reports. */
@Injectable({ providedIn: 'root' })
export class AdminApi {
  private readonly api = inject(ApiClient);

  stats(): Observable<AdminStats> {
    return this.api.get<AdminStats>('/admin/stats');
  }
}

/** The signed-in customer's events. */
@Injectable({ providedIn: 'root' })
export class EventApi {
  private readonly api = inject(ApiClient);

  /** Soonest first. */
  list(): Observable<PlannedEvent[]> {
    return this.api.get<PlannedEvent[]>('/events');
  }

  get(id: number): Observable<PlannedEvent> {
    return this.api.get<PlannedEvent>(`/events/${id}`);
  }

  overview(id: number): Observable<EventOverview> {
    return this.api.get<EventOverview>(`/events/${id}/overview`);
  }

  create(event: EventRequest): Observable<PlannedEvent> {
    return this.api.post<PlannedEvent>('/events', event);
  }

  update(id: number, event: EventRequest): Observable<PlannedEvent> {
    return this.api.put<PlannedEvent>(`/events/${id}`, event);
  }

  /** Refused with EVENT_HAS_BOOKINGS once any vendor has been asked. */
  delete(id: number): Observable<unknown> {
    return this.api.delete<unknown>(`/events/${id}`);
  }
}

/**
 * Booking requests, quotations, payment records and messages. Customers and vendors use the same
 * endpoints and each sees only their own bookings; every action returns the updated detail.
 */
@Injectable({ providedIn: 'root' })
export class BookingApi {
  private readonly api = inject(ApiClient);

  /** Newest first. */
  list(params: BookingListParams = {}): Observable<Page<Booking>> {
    return this.api.get<Page<Booking>>('/bookings', { ...params });
  }

  get(id: number): Observable<BookingDetail> {
    return this.api.get<BookingDetail>(`/bookings/${id}`);
  }

  create(request: CreateBookingRequest): Observable<BookingDetail> {
    return this.api.post<BookingDetail>('/bookings', request);
  }

  accept(id: number): Observable<BookingDetail> {
    return this.api.post<BookingDetail>(`/bookings/${id}/accept`, null);
  }

  confirm(id: number): Observable<BookingDetail> {
    return this.api.post<BookingDetail>(`/bookings/${id}/confirm`, null);
  }

  complete(id: number): Observable<BookingDetail> {
    return this.api.post<BookingDetail>(`/bookings/${id}/complete`, null);
  }

  reject(id: number, reason: string): Observable<BookingDetail> {
    return this.api.post<BookingDetail>(`/bookings/${id}/reject`, { reason });
  }

  cancel(id: number, reason: string): Observable<BookingDetail> {
    return this.api.post<BookingDetail>(`/bookings/${id}/cancel`, { reason });
  }

  history(id: number): Observable<BookingHistoryEntry[]> {
    return this.api.get<BookingHistoryEntry[]>(`/bookings/${id}/history`);
  }

  sendQuotation(id: number, quotation: QuotationRequest): Observable<BookingDetail> {
    return this.api.post<BookingDetail>(`/bookings/${id}/quotations`, quotation);
  }

  acceptQuotation(quotationId: number): Observable<BookingDetail> {
    return this.api.post<BookingDetail>(`/quotations/${quotationId}/accept`, null);
  }

  /** Declining closes the request (REJECTED). */
  declineQuotation(quotationId: number, reason: string): Observable<BookingDetail> {
    return this.api.post<BookingDetail>(`/quotations/${quotationId}/decline`, { reason });
  }

  recordPayment(id: number, payment: RecordPaymentRequest): Observable<BookingDetail> {
    return this.api.post<BookingDetail>(`/bookings/${id}/payments`, payment);
  }

  confirmPayment(paymentId: number): Observable<BookingDetail> {
    return this.api.post<BookingDetail>(`/payments/${paymentId}/confirm`, null);
  }

  rejectPayment(paymentId: number, note: string | null): Observable<BookingDetail> {
    return this.api.post<BookingDetail>(`/payments/${paymentId}/reject`, { note });
  }

  refund(paymentId: number, refund: RefundRequest): Observable<BookingDetail> {
    return this.api.post<BookingDetail>(`/payments/${paymentId}/refund`, refund);
  }

  /** Oldest first. Opening the thread marks the other party's messages as read. */
  messages(id: number): Observable<BookingMessage[]> {
    return this.api.get<BookingMessage[]>(`/bookings/${id}/messages`);
  }

  sendMessage(id: number, body: string): Observable<BookingMessage> {
    return this.api.post<BookingMessage>(`/bookings/${id}/messages`, { body });
  }
}

/** The signed-in user's notifications. */
@Injectable({ providedIn: 'root' })
export class NotificationApi {
  private readonly api = inject(ApiClient);

  /** Newest first. */
  list(page = 0, size = 10): Observable<Page<AppNotification>> {
    return this.api.get<Page<AppNotification>>('/notifications', { page, size });
  }

  unreadCount(): Observable<{ count: number }> {
    return this.api.get<{ count: number }>('/notifications/unread-count');
  }

  markRead(id: number): Observable<AppNotification> {
    return this.api.post<AppNotification>(`/notifications/${id}/read`, null);
  }

  markAllRead(): Observable<{ updated: number }> {
    return this.api.post<{ updated: number }>('/notifications/read-all', null);
  }
}

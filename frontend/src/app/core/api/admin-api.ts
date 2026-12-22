import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from './api-client';
import {
  AdminActivity,
  AdminActivityQuery,
  AdminBookingQuery,
  AdminBookingRow,
  AdminComplaint,
  AdminComplaintQuery,
  AdminEventCategory,
  AdminPaymentPage,
  AdminPaymentQuery,
  AdminReview,
  AdminReviewQuery,
  AdminUser,
  AdminUserQuery,
  AdminVendorCategory,
  AdminVendorDetail,
  AdminVendorQuery,
  AdminVendorRow,
  BookingsReport,
  CategoriesReport,
  CitiesReport,
  ComplaintActionRequest,
  EventCategoryRequest,
  PlatformSetting,
  ReportQuery,
  RevenueReport,
  ReviewStatusRequest,
  SettingsUpdateRequest,
  SignupsReport,
  UserStatusRequest,
  VendorAction,
  VendorCategoryRequest,
  VendorDecisionRequest,
} from './admin.models';
import { Page } from './api.models';

const VENDOR_ACTION_PATHS: Record<VendorAction, string> = {
  APPROVE: 'approve',
  REJECT: 'reject',
  SUSPEND: 'suspend',
  REINSTATE: 'reinstate',
};

/**
 * Admin tools (Phase 7): users, vendor verification, categories, oversight lists, moderation,
 * reports, settings and the audit log. The platform counts stay on `AdminApi.stats()`.
 */
@Injectable({ providedIn: 'root' })
export class AdminToolsApi {
  private readonly api = inject(ApiClient);

  // Users
  users(query: AdminUserQuery = {}): Observable<Page<AdminUser>> {
    return this.api.get<Page<AdminUser>>('/admin/users', { ...query });
  }

  setUserStatus(id: number, request: UserStatusRequest): Observable<AdminUser> {
    return this.api.patch<AdminUser>(`/admin/users/${id}/status`, request);
  }

  // Vendors
  vendors(query: AdminVendorQuery = {}): Observable<Page<AdminVendorRow>> {
    return this.api.get<Page<AdminVendorRow>>('/admin/vendors', { ...query });
  }

  vendor(id: number): Observable<AdminVendorDetail> {
    return this.api.get<AdminVendorDetail>(`/admin/vendors/${id}`);
  }

  decideVendor(id: number, action: VendorAction, request: VendorDecisionRequest): Observable<AdminVendorDetail> {
    return this.api.post<AdminVendorDetail>(`/admin/vendors/${id}/${VENDOR_ACTION_PATHS[action]}`, request);
  }

  // Categories
  eventCategories(): Observable<AdminEventCategory[]> {
    return this.api.get<AdminEventCategory[]>('/admin/categories/events');
  }

  createEventCategory(request: EventCategoryRequest): Observable<AdminEventCategory> {
    return this.api.post<AdminEventCategory>('/admin/categories/events', request);
  }

  updateEventCategory(id: number, request: EventCategoryRequest): Observable<AdminEventCategory> {
    return this.api.put<AdminEventCategory>(`/admin/categories/events/${id}`, request);
  }

  deleteEventCategory(id: number): Observable<void> {
    return this.api.delete<void>(`/admin/categories/events/${id}`);
  }

  vendorCategories(): Observable<AdminVendorCategory[]> {
    return this.api.get<AdminVendorCategory[]>('/admin/categories/vendors');
  }

  createVendorCategory(request: VendorCategoryRequest): Observable<AdminVendorCategory> {
    return this.api.post<AdminVendorCategory>('/admin/categories/vendors', request);
  }

  updateVendorCategory(id: number, request: VendorCategoryRequest): Observable<AdminVendorCategory> {
    return this.api.put<AdminVendorCategory>(`/admin/categories/vendors/${id}`, request);
  }

  deleteVendorCategory(id: number): Observable<void> {
    return this.api.delete<void>(`/admin/categories/vendors/${id}`);
  }

  // Oversight
  bookings(query: AdminBookingQuery = {}): Observable<Page<AdminBookingRow>> {
    return this.api.get<Page<AdminBookingRow>>('/admin/bookings', { ...query });
  }

  payments(query: AdminPaymentQuery = {}): Observable<AdminPaymentPage> {
    return this.api.get<AdminPaymentPage>('/admin/payments', { ...query });
  }

  // Moderation
  reviews(query: AdminReviewQuery = {}): Observable<Page<AdminReview>> {
    return this.api.get<Page<AdminReview>>('/admin/reviews', { ...query });
  }

  setReviewStatus(id: number, request: ReviewStatusRequest): Observable<AdminReview> {
    return this.api.patch<AdminReview>(`/admin/reviews/${id}/status`, request);
  }

  complaints(query: AdminComplaintQuery = {}): Observable<Page<AdminComplaint>> {
    return this.api.get<Page<AdminComplaint>>('/admin/complaints', { ...query });
  }

  actOnComplaint(id: number, request: ComplaintActionRequest): Observable<AdminComplaint> {
    return this.api.patch<AdminComplaint>(`/admin/complaints/${id}`, request);
  }

  // Reports
  signupsReport(query: ReportQuery): Observable<SignupsReport> {
    return this.api.get<SignupsReport>('/admin/reports/signups', { ...query });
  }

  bookingsReport(query: ReportQuery): Observable<BookingsReport> {
    return this.api.get<BookingsReport>('/admin/reports/bookings', { ...query });
  }

  revenueReport(query: ReportQuery): Observable<RevenueReport> {
    return this.api.get<RevenueReport>('/admin/reports/revenue', { ...query });
  }

  categoriesReport(query: ReportQuery): Observable<CategoriesReport> {
    return this.api.get<CategoriesReport>('/admin/reports/categories', { ...query });
  }

  citiesReport(query: ReportQuery): Observable<CitiesReport> {
    return this.api.get<CitiesReport>('/admin/reports/cities', { ...query });
  }

  // Settings and audit log
  settings(): Observable<PlatformSetting[]> {
    return this.api.get<PlatformSetting[]>('/admin/settings');
  }

  updateSettings(request: SettingsUpdateRequest): Observable<PlatformSetting[]> {
    return this.api.put<PlatformSetting[]>('/admin/settings', request);
  }

  activity(query: AdminActivityQuery = {}): Observable<Page<AdminActivity>> {
    return this.api.get<Page<AdminActivity>>('/admin/activity-logs', { ...query });
  }
}

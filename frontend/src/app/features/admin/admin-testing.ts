/**
 * Test helpers for the admin pages: an admin session, page envelopes, sample rows and text helpers.
 * Only spec files import this.
 */
import { ComponentFixture } from '@angular/core/testing';
import { testAuthResponse } from '../../../testing/test-providers';
import {
  AdminActivity,
  AdminBookingRow,
  AdminComplaint,
  AdminEventCategory,
  AdminPaymentRow,
  AdminReview,
  AdminUser,
  AdminVendorCategory,
  AdminVendorDetail,
  AdminVendorRow,
  PlatformSetting,
} from '../../core/api/admin.models';
import { Page } from '../../core/api/api.models';
import { SESSION_STORAGE_KEY } from '../../core/auth/auth.service';

/** Signs in as an admin (user id 1) through the stored session. */
export function seedAdminSession(): void {
  localStorage.clear();
  const res = testAuthResponse({ id: 1, role: 'ADMIN', fullName: 'Meera Admin', email: 'admin@example.com' });
  localStorage.setItem(
    SESSION_STORAGE_KEY,
    JSON.stringify({ token: res.accessToken, expiresAt: res.expiresAt, user: res.user }),
  );
}

export function pageOf<T>(items: T[], changes: Partial<Page<T>> = {}): Page<T> {
  return { items, page: 0, size: 20, totalItems: items.length, totalPages: 1, ...changes };
}

/** Resources deliver their value in a microtask, so wait a turn before rendering. */
export async function renderFixture<T>(fixture: ComponentFixture<T>): Promise<HTMLElement> {
  await new Promise((resolve) => setTimeout(resolve));
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

/** Visible text with the text nodes joined by spaces (the compiler drops whitespace-only nodes). */
export function textOf(el: Element | null): string {
  if (!el) {
    return '';
  }
  const parts: string[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n.textContent?.trim();
    if (t) {
      parts.push(t);
    }
  }
  return parts.join(' ').replace(/\s+/g, ' ');
}

/** The first button whose text contains `label`, within `root`. */
export function buttonNamed(root: Element, label: string): HTMLButtonElement {
  const button = Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find((b) => textOf(b).includes(label));
  if (!button) {
    throw new Error(`No button named "${label}" in: ${textOf(root)}`);
  }
  return button;
}

export function hasButton(root: Element, label: string): boolean {
  return Array.from(root.querySelectorAll('button')).some((b) => textOf(b).includes(label));
}

export function typeInto(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string): void {
  el.value = value;
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input'));
}

// ---- Sample rows ----

export function vendorRow(id: number, changes: Partial<AdminVendorRow> = {}): AdminVendorRow {
  return {
    id,
    userId: 100 + id,
    businessName: `Studio ${id}`,
    slug: `studio-${id}`,
    ownerName: `Owner ${id}`,
    email: `owner${id}@example.com`,
    phone: '+91 98765 43210',
    city: 'Jaipur',
    primaryCategory: { code: 'photography', name: 'Photography', icon: 'camera' },
    verificationStatus: 'PENDING',
    verifiedAt: null,
    createdAt: '2026-12-10T09:00:00Z',
    serviceCount: 2,
    packageCount: 3,
    accountStatus: 'ACTIVE',
    demo: false,
    actions: ['APPROVE', 'REJECT'],
    ...changes,
  };
}

export function vendorDetail(id: number, changes: Partial<AdminVendorDetail> = {}): AdminVendorDetail {
  return {
    ...vendorRow(id),
    tagline: 'Candid wedding stories',
    description: 'We photograph weddings and family events across Rajasthan.',
    address: '12 MI Road, Jaipur',
    website: 'https://example.com',
    instagram: 'studio.example',
    yearsInBusiness: 6,
    startingPrice: 25_000,
    startingPriceUnit: 'FIXED',
    categories: [{ code: 'photography', name: 'Photography', icon: 'camera' }],
    serviceAreas: ['Jaipur', 'Udaipur'],
    cancellationPolicy: 'Advance refundable up to 30 days before.',
    ratingAvg: null,
    reviewCount: 0,
    featured: false,
    bookingsByStatus: {},
    history: [],
    ...changes,
  };
}

export function adminUser(id: number, changes: Partial<AdminUser> = {}): AdminUser {
  return {
    id,
    email: `user${id}@example.com`,
    fullName: `User ${id}`,
    phone: null,
    role: 'CUSTOMER',
    status: 'ACTIVE',
    preferredLanguage: 'en',
    city: 'Pune',
    vendorProfileId: null,
    businessName: null,
    bookingCount: 0,
    lastLoginAt: '2026-12-20T08:00:00Z',
    createdAt: '2026-11-01T10:00:00Z',
    demo: false,
    ...changes,
  };
}

export function eventCategory(id: number, changes: Partial<AdminEventCategory> = {}): AdminEventCategory {
  return {
    id,
    code: `event-${id}`,
    groupCode: 'PERSONAL',
    name: `Event type ${id}`,
    description: null,
    icon: 'cake',
    trending: false,
    sortOrder: id * 10,
    active: true,
    usage: 0,
    ...changes,
  };
}

export function vendorCategory(id: number, changes: Partial<AdminVendorCategory> = {}): AdminVendorCategory {
  return {
    id,
    code: `service-${id}`,
    name: `Service ${id}`,
    description: null,
    icon: 'camera',
    sortOrder: id * 10,
    active: true,
    usage: 0,
    ...changes,
  };
}

export function bookingRow(id: number, changes: Partial<AdminBookingRow> = {}): AdminBookingRow {
  return {
    id,
    bookingRef: `EV-2026-${String(id).padStart(5, '0')}`,
    status: 'REQUESTED',
    paymentStatus: 'PENDING',
    customerName: `Customer ${id}`,
    customerEmail: `customer${id}@example.com`,
    vendorName: `Studio ${id}`,
    vendorSlug: `studio-${id}`,
    eventTitle: `Event ${id}`,
    packageName: 'Full day',
    startAt: '2027-01-15T04:30:00Z',
    endAt: '2027-01-15T12:30:00Z',
    allDay: false,
    estimatedAmount: 40_000,
    agreedAmount: null,
    amountPaid: 0,
    createdAt: '2026-12-15T10:00:00Z',
    demo: false,
    ...changes,
  };
}

export function paymentRow(id: number, changes: Partial<AdminPaymentRow> = {}): AdminPaymentRow {
  return {
    id,
    bookingId: 50 + id,
    bookingRef: `EV-2026-${String(50 + id).padStart(5, '0')}`,
    amount: 10_000,
    kind: 'ADVANCE',
    method: 'UPI',
    status: 'CONFIRMED',
    reference: null,
    customerName: `Customer ${id}`,
    vendorName: `Studio ${id}`,
    paidAt: '2026-12-16T10:00:00Z',
    createdAt: '2026-12-16T10:00:00Z',
    demo: false,
    ...changes,
  };
}

export function review(id: number, changes: Partial<AdminReview> = {}): AdminReview {
  return {
    id,
    vendorName: `Studio ${id}`,
    vendorSlug: `studio-${id}`,
    customerName: `Customer ${id}`,
    bookingRef: `EV-2026-${String(id).padStart(5, '0')}`,
    rating: 4,
    title: 'Lovely photos',
    body: 'They arrived on time and the photos were ready in a week.',
    verified: true,
    vendorReply: null,
    status: 'PUBLISHED',
    reportCount: 0,
    lastReportReason: null,
    createdAt: '2026-12-18T10:00:00Z',
    demo: false,
    ...changes,
  };
}

export function complaint(id: number, changes: Partial<AdminComplaint> = {}): AdminComplaint {
  return {
    id,
    subject: `Complaint ${id}`,
    description: 'The vendor has not replied for a week.',
    status: 'OPEN',
    raisedBy: { id: 20 + id, fullName: `Customer ${id}`, email: `customer${id}@example.com`, role: 'CUSTOMER' },
    bookingId: 70 + id,
    bookingRef: `EV-2026-${String(70 + id).padStart(5, '0')}`,
    vendorName: `Studio ${id}`,
    vendorSlug: `studio-${id}`,
    assignedAdmin: null,
    resolution: null,
    createdAt: '2026-12-19T10:00:00Z',
    updatedAt: '2026-12-19T10:00:00Z',
    actions: ['TAKE', 'CLOSE'],
    ...changes,
  };
}

export function setting(key: string, changes: Partial<PlatformSetting> = {}): PlatformSetting {
  return {
    key,
    value: 'true',
    type: 'BOOLEAN',
    description: `Setting ${key}`,
    min: null,
    max: null,
    maxLength: null,
    updatedAt: null,
    updatedBy: null,
    ...changes,
  };
}

export function activity(id: number, changes: Partial<AdminActivity> = {}): AdminActivity {
  return {
    id,
    admin: { id: 1, fullName: 'Meera Admin' },
    action: 'VENDOR_APPROVED',
    targetType: 'VENDOR',
    targetId: 5,
    targetLabel: 'Studio 5',
    details: null,
    ipAddress: '127.0.0.1',
    createdAt: '2026-12-20T10:00:00Z',
    ...changes,
  };
}

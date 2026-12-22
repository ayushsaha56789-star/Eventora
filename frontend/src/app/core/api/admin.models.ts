/**
 * Shapes for the admin tools (Phase 7). See the `/api/admin` section of docs/API.md.
 * Every list is a zero-based {@link Page}; every change is written to the audit log by the server.
 */
import {
  BookingStatus,
  EventGroup,
  Language,
  Page,
  PaymentKind,
  PaymentMethod,
  PaymentRecordStatus,
  PaymentStatus,
  PriceUnit,
  Role,
  VerificationStatus,
} from './api.models';

/** Page size the admin lists ask for. */
export const ADMIN_PAGE_SIZE = 20;
/** Longest search text the lists send. */
export const ADMIN_SEARCH_MAX = 100;

// ---- Users ----

export type UserStatus = 'ACTIVE' | 'SUSPENDED';
export const USER_STATUSES: readonly UserStatus[] = ['ACTIVE', 'SUSPENDED'];
export const ROLES: readonly Role[] = ['CUSTOMER', 'VENDOR', 'ADMIN'];

export interface AdminUser {
  id: number;
  email: string;
  fullName: string;
  phone: string | null;
  role: Role;
  status: UserStatus;
  preferredLanguage: Language;
  /** The customer's city, or the vendor's business city. */
  city: string | null;
  /** Vendors only. */
  vendorProfileId: number | null;
  businessName: string | null;
  /** Bookings made (customers) or received (vendors). */
  bookingCount: number;
  lastLoginAt: string | null;
  createdAt: string;
  demo: boolean;
}

export interface AdminUserQuery {
  q?: string;
  role?: Role;
  status?: UserStatus;
  page?: number;
  size?: number;
}

/** A reason is required to suspend, optional to reactivate. Admins can't change their own status. */
export interface UserStatusRequest {
  status: UserStatus;
  reason: string | null;
}

// ---- Vendors ----

export type VendorAction = 'APPROVE' | 'REJECT' | 'SUSPEND' | 'REINSTATE';
export const VERIFICATION_STATUSES: readonly VerificationStatus[] = ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'];
/** REJECT and SUSPEND need a reason, which the vendor is shown. */
export const VENDOR_ACTIONS_NEEDING_REASON: ReadonlySet<VendorAction> = new Set(['REJECT', 'SUSPEND']);

export interface AdminCategoryRef {
  code: string;
  name: string;
  icon: string;
}

export interface AdminVendorRow {
  /** The vendor profile id. */
  id: number;
  userId: number;
  businessName: string;
  slug: string;
  ownerName: string;
  email: string;
  phone: string | null;
  city: string;
  primaryCategory: AdminCategoryRef | null;
  verificationStatus: VerificationStatus;
  verifiedAt: string | null;
  /** When the profile was created, which is when it joined the queue. */
  createdAt: string;
  serviceCount: number;
  packageCount: number;
  accountStatus: UserStatus;
  demo: boolean;
  /** What the admin may do next. The buttons shown follow this list exactly. */
  actions: VendorAction[];
}

export interface AdminVendorQuery {
  status?: VerificationStatus;
  q?: string;
  page?: number;
  size?: number;
}

export interface AdminVendorDetail extends AdminVendorRow {
  tagline: string | null;
  description: string | null;
  address: string | null;
  website: string | null;
  instagram: string | null;
  yearsInBusiness: number | null;
  startingPrice: number | null;
  startingPriceUnit: PriceUnit | null;
  categories: AdminCategoryRef[];
  serviceAreas: string[];
  cancellationPolicy: string | null;
  ratingAvg: number | null;
  reviewCount: number;
  featured: boolean;
  bookingsByStatus: Partial<Record<BookingStatus, number>>;
  /** Verification decisions on this vendor, newest first. */
  history: AdminActivity[];
}

export interface VendorDecisionRequest {
  reason: string | null;
}

// ---- Categories ----

export interface AdminEventCategory {
  id: number;
  code: string;
  groupCode: EventGroup;
  name: string;
  description: string | null;
  icon: string;
  trending: boolean;
  sortOrder: number;
  active: boolean;
  /** Events that use this type; a used category can be switched off but not deleted. */
  usage: number;
}

export interface AdminVendorCategory {
  id: number;
  code: string;
  name: string;
  description: string | null;
  icon: string;
  sortOrder: number;
  active: boolean;
  /** Vendors listed under this service. */
  usage: number;
}

export type CategoryKind = 'events' | 'vendors';
/** Lower-case letters, digits and hyphens, 2–40 characters; can't be changed later. */
export const CATEGORY_CODE_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const CATEGORY_CODE_MAX = 40;
export const CATEGORY_NAME_MAX = 80;
export const CATEGORY_DESCRIPTION_MAX = 300;
export const CATEGORY_SORT_MAX = 999;

export interface EventCategoryRequest {
  code: string;
  groupCode: EventGroup;
  name: string;
  description: string | null;
  icon: string;
  trending: boolean;
  sortOrder: number;
  active: boolean;
}

export interface VendorCategoryRequest {
  code: string;
  name: string;
  description: string | null;
  icon: string;
  sortOrder: number;
  active: boolean;
}

// ---- Bookings and payments ----

export interface AdminBookingRow {
  id: number;
  bookingRef: string;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  customerName: string;
  customerEmail: string;
  vendorName: string;
  vendorSlug: string;
  eventTitle: string;
  packageName: string | null;
  startAt: string;
  endAt: string;
  allDay: boolean;
  estimatedAmount: number | null;
  agreedAmount: number | null;
  amountPaid: number;
  createdAt: string;
  demo: boolean;
}

export interface AdminBookingQuery {
  q?: string;
  status?: BookingStatus;
  page?: number;
  size?: number;
}

export interface AdminPaymentRow {
  id: number;
  bookingId: number;
  bookingRef: string;
  amount: number;
  kind: PaymentKind;
  method: PaymentMethod;
  status: PaymentRecordStatus;
  reference: string | null;
  customerName: string;
  vendorName: string;
  paidAt: string | null;
  createdAt: string;
  demo: boolean;
}

export interface AdminPaymentQuery {
  status?: PaymentRecordStatus;
  method?: PaymentMethod;
  page?: number;
  size?: number;
}

/** Sums over every payment that matches the filter, not just this page. */
export interface AdminPaymentTotals {
  confirmed: number;
  refunded: number;
  awaitingConfirmation: number;
}

export interface AdminPaymentPage extends Page<AdminPaymentRow> {
  totals: AdminPaymentTotals;
}

// ---- Reviews ----

export type ReviewStatus = 'PUBLISHED' | 'HIDDEN' | 'FLAGGED';
export const REVIEW_STATUSES: readonly ReviewStatus[] = ['FLAGGED', 'PUBLISHED', 'HIDDEN'];

export interface AdminReview {
  id: number;
  vendorName: string;
  vendorSlug: string;
  customerName: string;
  bookingRef: string | null;
  rating: number;
  title: string | null;
  body: string;
  /** Set by the server only when the booking was completed. */
  verified: boolean;
  vendorReply: string | null;
  status: ReviewStatus;
  reportCount: number;
  lastReportReason: string | null;
  createdAt: string;
  demo: boolean;
}

export interface AdminReviewQuery {
  q?: string;
  status?: ReviewStatus;
  page?: number;
  size?: number;
}

/** Publish (clears any reports) or hide. A note is required to hide. */
export interface ReviewStatusRequest {
  status: 'PUBLISHED' | 'HIDDEN';
  note: string | null;
}

// ---- Complaints ----

export type ComplaintStatus = 'OPEN' | 'IN_REVIEW' | 'RESOLVED' | 'CLOSED';
export const COMPLAINT_STATUSES: readonly ComplaintStatus[] = ['OPEN', 'IN_REVIEW', 'RESOLVED', 'CLOSED'];
/** TAKE assigns it to the caller and moves it to IN_REVIEW. RESOLVE needs a note, the resolution. */
export type ComplaintAction = 'TAKE' | 'RESOLVE' | 'CLOSE' | 'REOPEN';

export interface AdminPersonRef {
  id: number;
  fullName: string;
  email: string;
  role: Role;
}

export interface AdminComplaint {
  id: number;
  subject: string;
  description: string;
  status: ComplaintStatus;
  raisedBy: AdminPersonRef;
  bookingId: number | null;
  bookingRef: string | null;
  vendorName: string | null;
  vendorSlug: string | null;
  assignedAdmin: { id: number; fullName: string } | null;
  resolution: string | null;
  createdAt: string;
  updatedAt: string;
  actions: ComplaintAction[];
}

export interface AdminComplaintQuery {
  q?: string;
  status?: ComplaintStatus;
  page?: number;
  size?: number;
}

export interface ComplaintActionRequest {
  action: ComplaintAction;
  note: string | null;
}

// ---- Reports ----

export type ReportType = 'signups' | 'bookings' | 'revenue' | 'categories' | 'cities';
export const REPORT_MONTH_CHOICES: readonly number[] = [3, 6, 12];

export interface ReportQuery {
  months: number;
  /** Leave out DEMO DATA rows. */
  excludeDemo: boolean;
}

/** `month` is `YYYY-MM`, oldest first; months with nothing in them are still listed, as zero. */
export interface SignupsReport {
  months: { month: string; customers: number; vendors: number }[];
  demoRows: number;
}

export interface BookingsReport {
  months: { month: string; requested: number; confirmed: number; cancelled: number }[];
  demoRows: number;
}

/** Agreed value of confirmed and completed bookings, and payments confirmed less refunds. Rupees. */
export interface RevenueReport {
  months: { month: string; agreed: number; paid: number }[];
  demoRows: number;
}

export interface CategoriesReport {
  rows: { code: string; name: string; icon: string | null; vendors: number; bookings: number }[];
  demoRows: number;
}

export interface CitiesReport {
  rows: { city: string; vendors: number; events: number; bookings: number }[];
  demoRows: number;
}

// ---- Settings ----

export type SettingType = 'BOOLEAN' | 'NUMBER' | 'TEXT';

export interface PlatformSetting {
  key: string;
  /** Always a string; BOOLEAN is `true`/`false`, NUMBER a whole number. */
  value: string;
  type: SettingType;
  /** English description from the server, used when the page has no translation for the key. */
  description: string;
  min: number | null;
  max: number | null;
  /** TEXT only. */
  maxLength: number | null;
  updatedAt: string | null;
  updatedBy: string | null;
}

/** Only the keys that change. Unknown keys are refused with `SETTING_UNKNOWN`. */
export interface SettingsUpdateRequest {
  values: Record<string, string>;
}

// ---- Audit log ----

export interface AdminActivity {
  id: number;
  admin: { id: number; fullName: string } | null;
  /** For example `VENDOR_APPROVED`; see docs/API.md for the list. */
  action: string;
  targetType: string;
  targetId: number | null;
  /** A readable name for the target (business name, email, category name…), if it still exists. */
  targetLabel: string | null;
  /** Such as the reason given, or the settings that changed. */
  details: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
}

export interface AdminActivityQuery {
  action?: string;
  targetType?: string;
  page?: number;
  size?: number;
}

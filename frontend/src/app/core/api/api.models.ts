/**
 * Shapes returned by the Eventora REST API (see docs/API.md).
 * Every success response is wrapped in {@link ApiResponse}; errors use {@link ApiErrorResponse}.
 */

export interface ApiResponse<T> {
  success: true;
  data: T;
  message: string | null;
  timestamp: string;
}

export interface ApiErrorResponse {
  success: false;
  error: { code: string; message: string; fields?: Record<string, string> };
  path: string;
  timestamp: string;
}

/** Zero-based page of results. */
export interface Page<T> {
  items: T[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
}

export type Role = 'CUSTOMER' | 'VENDOR' | 'ADMIN';
export type Language = 'en' | 'hi';
export type AccountType = 'CUSTOMER' | 'VENDOR';
export type EventGroup = 'PERSONAL' | 'WEDDING' | 'COLLEGE' | 'TRADITIONAL' | 'CORPORATE' | 'CUSTOM';
export type PriceUnit = 'FIXED' | 'PER_GUEST' | 'PER_HOUR' | 'PER_DAY';
export type VerificationStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

export const EVENT_GROUPS: readonly EventGroup[] = [
  'PERSONAL',
  'WEDDING',
  'COLLEGE',
  'TRADITIONAL',
  'CORPORATE',
  'CUSTOM',
];

// ---- Auth and account ----

export interface UserSummary {
  id: number;
  email: string;
  fullName: string;
  role: Role;
  preferredLanguage: Language;
  /** True for DEMO DATA accounts. */
  demo: boolean;
}

export interface AuthResponse {
  accessToken: string;
  tokenType: 'Bearer';
  /** ISO-8601 instant. */
  expiresAt: string;
  user: UserSummary;
}

export interface RegisterRequest {
  accountType: AccountType;
  fullName: string;
  email: string;
  password: string;
  phone?: string;
  city?: string;
  preferredLanguage?: Language;
  businessName?: string;
  vendorCategory?: string;
  /** See {@link LoginRequest.rememberMe}. */
  rememberMe?: boolean;
}

export interface LoginRequest {
  email: string;
  password: string;
  /** True: stay signed in for 30 days after last using the app. Otherwise until the browser closes. */
  rememberMe?: boolean;
}

export interface UserProfile {
  id: number;
  email: string;
  fullName: string;
  phone?: string;
  role: Role;
  preferredLanguage: Language;
  demo: boolean;
  customer?: { city?: string };
  vendor?: {
    businessName: string;
    slug: string;
    city?: string;
    verificationStatus: VerificationStatus;
    primaryCategoryCode?: string;
    /** Where the vendor takes UPI payments; absent until they add one. Never set on demo vendors. */
    upiId?: string;
  };
  /** Whether this person wants their notifications by email too (on unless they turned it off). */
  emailNotifications: boolean;
  /** Whether this server sends emails at all; when it doesn't, notifications appear only in the app. */
  emailAvailable: boolean;
}

export interface UpdateProfileRequest {
  fullName?: string;
  /** An empty string clears the phone number. */
  phone?: string;
  /** Customers only. */
  city?: string;
  preferredLanguage?: Language;
  emailNotifications?: boolean;
  /** Vendors only (not demo vendors): the UPI ID customers pay at. An empty string removes it. */
  upiId?: string;
}

// ---- Catalogue ----

export interface EventCategory {
  code: string;
  group: EventGroup;
  name: string;
  description: string;
  /** Lucide icon name in kebab-case. */
  icon: string;
  imageUrl: string | null;
  trending: boolean;
}

export interface VendorCategory {
  code: string;
  name: string;
  description: string;
  icon: string;
  imageUrl: string | null;
}

export interface SuggestedService {
  vendorCategory: VendorCategory;
  essential: boolean;
  defaultBudgetPercent: number;
}

export interface EventCategoryDetail {
  category: EventCategory;
  suggestedServices: SuggestedService[];
  /** Always true: the split is a sample estimate, not a quote. */
  budgetSplitIsEstimate: boolean;
}

// ---- Vendors and packages ----

export interface VendorCard {
  slug: string;
  businessName: string;
  tagline: string | null;
  city: string;
  primaryCategory: VendorCategory;
  startingPrice: number | null;
  startingPriceUnit: PriceUnit | null;
  featured: boolean;
  /** Null until the vendor has published reviews. */
  ratingAvg: number | null;
  reviewCount: number;
  coverImageUrl: string | null;
  demo: boolean;
}

export interface PackageCard {
  id: number;
  name: string;
  price: number;
  priceUnit: PriceUnit;
  minGuests: number | null;
  maxGuests: number | null;
  inclusions: string[];
  vendor: {
    slug: string;
    businessName: string;
    city: string;
    category: VendorCategory;
    demo: boolean;
  };
  demo: boolean;
}

export type VendorSort = 'recommended' | 'price_asc' | 'price_desc' | 'rating' | 'newest';

export const VENDOR_SORTS: readonly VendorSort[] = ['recommended', 'price_asc', 'price_desc', 'rating', 'newest'];

export interface VendorSearchParams {
  q?: string;
  category?: string;
  eventType?: string;
  city?: string;
  /** A vendor matches when one active package fits minPrice, maxPrice and guests together. */
  minPrice?: number;
  maxPrice?: number;
  guests?: number;
  /** Minimum average rating, 0–5. Vendors without reviews never match a rating above 0. */
  rating?: number;
  sort?: VendorSort;
  page?: number;
  size?: number;
}

export interface VendorPackage {
  id: number;
  name: string;
  description: string | null;
  price: number;
  priceUnit: PriceUnit;
  minGuests: number | null;
  maxGuests: number | null;
  durationHours: number | null;
  inclusions: string[];
  extraCharges: string | null;
  cancellationPolicy: string | null;
  demo: boolean;
}

export interface VendorService {
  id: number;
  title: string;
  description: string | null;
  category: VendorCategory;
  /** Active packages only, cheapest first. */
  packages: VendorPackage[];
}

/** Public vendor profile. Contact details are never part of it. */
export interface VendorDetail {
  slug: string;
  businessName: string;
  tagline: string | null;
  description: string | null;
  city: string;
  serviceAreas: string[];
  primaryCategory: VendorCategory;
  categories: VendorCategory[];
  yearsInBusiness: number | null;
  website: string | null;
  instagram: string | null;
  startingPrice: number | null;
  startingPriceUnit: PriceUnit | null;
  featured: boolean;
  ratingAvg: number | null;
  reviewCount: number;
  coverImageUrl: string | null;
  logoUrl: string | null;
  cancellationPolicy: string | null;
  services: VendorService[];
  demo: boolean;
  /**
   * Where the business is, once the server has looked up the vendor's saved address (see
   * docs/MAPS.md). Missing when there is no address, the lookup is off or hasn't run yet, or the
   * address changed since; the page then shows approximate city areas.
   */
  location?: VendorLocation | null;
}

/**
 * How a vendor's point is shown: `EXACT` only when the vendor chose to show their business location
 * (venues, studios); `AREA` (the default) is a rounded point for the neighbourhood, never a street.
 */
export type LocationPrecision = 'EXACT' | 'AREA';

/** Coordinates worked out by the server from the vendor's saved address (never typed by customers). */
export interface VendorLocation {
  latitude: number;
  longitude: number;
  precision: LocationPrecision;
}

/** A map area in degrees. The server takes at most 5 degrees each way. */
export interface MapBox {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** The search filters that also apply to the map (no sort or paging). */
export type VendorMapFilters = Omit<VendorSearchParams, 'sort' | 'page' | 'size'>;

/** A vendor with a location inside the map area, from GET /vendors/map. */
export interface VendorMapPin {
  slug: string;
  businessName: string;
  primaryCategory: VendorCategory;
  city: string;
  location: VendorLocation;
  demo: boolean;
}

export interface VendorMap {
  /** At most 200, recommended first. */
  pins: VendorMapPin[];
  /** True when more vendors matched than were sent. */
  truncated: boolean;
}

/** A package returned by GET /packages/compare, with its vendor. */
export interface ComparedPackage extends VendorPackage {
  serviceTitle: string;
  category: VendorCategory;
  vendor: VendorCard;
}

export interface Favourite {
  vendor: VendorCard;
  /** ISO-8601 instant. */
  savedAt: string;
}

export interface FavouriteStatus {
  slug: string;
  favourite: boolean;
}

export interface VendorDashboard {
  businessName: string;
  slug: string;
  tagline: string | null;
  city: string;
  verificationStatus: VerificationStatus;
  primaryCategory: VendorCategory;
  categories: VendorCategory[];
  serviceAreas: string[];
  startingPrice: number | null;
  startingPriceUnit: PriceUnit | null;
  serviceCount: number;
  packageCount: number;
  demo: boolean;
}

// ---- Home and admin ----

export interface HomeStats {
  approvedVendors: number;
  cities: number;
  eventCategories: number;
  vendorCategories: number;
  packages: number;
}

export interface HomeFeed {
  stats: HomeStats;
  eventCategories: EventCategory[];
  trendingEvents: EventCategory[];
  vendorCategories: VendorCategory[];
  featuredVendors: VendorCard[];
  budgetPackages: PackageCard[];
  /** When true the vendors, packages and prices shown are fictional DEMO DATA. */
  demoDataPresent: boolean;
}

export interface AdminStats {
  totalUsers: number;
  usersByRole: Partial<Record<Role, number>>;
  vendorsByStatus: Partial<Record<VerificationStatus, number>>;
  eventCategories: number;
  vendorCategories: number;
  demoUsers: number;
}

// ---- Events (Phase 3) ----

export type EventStatus = 'PLANNING' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';
/** OWNER and EDITOR can change an event and book vendors for it; VIEWER can only read. */
export type MemberRole = 'OWNER' | 'EDITOR' | 'VIEWER';

/** The event type code that needs a `customCategoryName`. */
export const CUSTOM_EVENT_TYPE = 'custom';

export interface EventTypeSummary {
  code: string;
  name: string;
  icon: string;
}

/**
 * A customer's event. Dates are `YYYY-MM-DD` and times `HH:mm:ss`, both local to India.
 * `endTime` needs a `startTime`; a start time alone means the event runs on from then.
 */
export interface PlannedEvent {
  id: number;
  title: string;
  eventType: EventTypeSummary;
  customCategoryName: string | null;
  description: string | null;
  eventDate: string;
  startTime: string | null;
  endTime: string | null;
  city: string;
  venueAddress: string | null;
  guestCount: number | null;
  totalBudget: number | null;
  status: EventStatus;
  myRole: MemberRole;
  demo: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Create or replace an event (PUT replaces every field). */
export interface EventRequest {
  title: string;
  eventType: string;
  customCategoryName: string | null;
  description: string | null;
  eventDate: string;
  startTime: string | null;
  endTime: string | null;
  city: string;
  venueAddress: string | null;
  guestCount: number | null;
  totalBudget: number | null;
}

/**
 * An event with its booking summary. `agreedTotal` adds up accepted, confirmed and completed
 * bookings; `paidTotal` is net of refunds; `budgetRemaining` is null without a budget;
 * `daysToGo` is negative once the date has passed.
 */
export interface EventOverview {
  event: PlannedEvent;
  bookingsByStatus: Partial<Record<BookingStatus, number>>;
  openBookings: number;
  agreedTotal: number;
  paidTotal: number;
  budgetRemaining: number | null;
  daysToGo: number;
}

// ---- Bookings, quotations, payments and messages (Phase 3) ----

export type BookingStatus =
  | 'REQUESTED'
  | 'QUOTATION_SENT'
  | 'ACCEPTED'
  | 'CONFIRMED'
  | 'CANCELLED'
  | 'COMPLETED'
  | 'REJECTED';

export const BOOKING_STATUSES: readonly BookingStatus[] = [
  'REQUESTED',
  'QUOTATION_SENT',
  'ACCEPTED',
  'CONFIRMED',
  'COMPLETED',
  'CANCELLED',
  'REJECTED',
];

/** Statuses in which a request is still live. */
export const OPEN_BOOKING_STATUSES: readonly BookingStatus[] = ['REQUESTED', 'QUOTATION_SENT', 'ACCEPTED', 'CONFIRMED'];

/** Worked out by the backend from confirmed payment records; never set by hand. */
export type PaymentStatus =
  | 'NOT_REQUIRED'
  | 'PENDING'
  | 'ADVANCE_PAID'
  | 'PARTIALLY_PAID'
  | 'FULLY_PAID'
  | 'REFUNDED';

/** What the signed-in party may do next. The buttons shown follow this list exactly. */
export type BookingAction =
  | 'SEND_QUOTATION'
  | 'ACCEPT'
  | 'REJECT'
  | 'CONFIRM'
  | 'COMPLETE'
  | 'CANCEL'
  | 'ACCEPT_QUOTATION'
  | 'DECLINE_QUOTATION'
  | 'RECORD_PAYMENT'
  | 'REFUND'
  | 'MESSAGE'
  /** Customer only: the booking is completed and not reviewed yet (Phase 5). */
  | 'REVIEW';

export type Party = 'CUSTOMER' | 'VENDOR';

export interface BookingEventPart {
  id: number;
  title: string;
  eventType: string;
  eventTypeName: string;
  customCategoryName: string | null;
  eventDate: string;
  city: string;
  guestCount: number | null;
}

export interface BookingVendorPart {
  slug: string;
  businessName: string;
  city: string;
  coverImageUrl: string | null;
  primaryCategory: VendorCategory;
  demo: boolean;
}

/** The package as it was when the request was sent. */
export interface BookingPackagePart {
  id: number | null;
  name: string;
  price: number;
  priceUnit: PriceUnit;
}

/**
 * A booking as one party sees it. `date`, `startTime` and `endTime` are India time; `endTime` is
 * null when the booking runs to the end of the day, and both times are null for a whole day.
 * Neither side sees the other's email, phone or address.
 */
export interface Booking {
  id: number;
  bookingRef: string;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  event: BookingEventPart;
  vendor: BookingVendorPart;
  customer: { name: string };
  servicePackage: BookingPackagePart | null;
  startAt: string;
  endAt: string;
  allDay: boolean;
  date: string;
  startTime: string | null;
  endTime: string | null;
  guestCount: number | null;
  estimatedAmount: number | null;
  agreedAmount: number | null;
  advanceAmount: number | null;
  amountPaid: number;
  amountRefunded: number;
  /** Null for cancelled and rejected bookings, and before an amount is agreed. */
  balanceDue: number | null;
  customerNote: string | null;
  rejectionReason: string | null;
  cancelledBy: Party | null;
  cancelReason: string | null;
  confirmedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  unreadMessages: number;
  actions: BookingAction[];
  demo: boolean;
  createdAt: string;
  updatedAt: string;
}

export type QuotationStatus = 'SENT' | 'ACCEPTED' | 'DECLINED' | 'SUPERSEDED' | 'EXPIRED' | 'WITHDRAWN';

export interface QuotationLineItem {
  label: string;
  amount: number;
}

/** `status` is EXPIRED for a SENT quotation past its valid-until date. */
export interface Quotation {
  id: number;
  bookingId: number;
  versionNo: number;
  amount: number;
  advanceAmount: number | null;
  terms: string | null;
  validUntil: string;
  status: QuotationStatus;
  lineItems: QuotationLineItem[];
  createdAt: string;
}

export interface BookingHistoryEntry {
  fromStatus: BookingStatus | null;
  toStatus: BookingStatus;
  /** Null if the account was deleted. */
  changedBy: Party | null;
  /** Someone's own words (a reason, a vendor's note). Notes the server writes are `noteCode`. */
  note: string | null;
  /** What the server noted about a quotation, shown in the reader's language. Older servers leave it out. */
  noteCode?: HistoryNoteCode | null;
  /** The quotation the `noteCode` is about. */
  quotationVersion?: number | null;
  createdAt: string;
}

export type HistoryNoteCode = 'QUOTATION_SENT' | 'QUOTATION_ACCEPTED' | 'QUOTATION_DECLINED';

export type PaymentKind = 'ADVANCE' | 'INSTALMENT' | 'FINAL' | 'REFUND';
/** How the money was said to move. Eventora records payments; it never processes them. */
export type PaymentMethod = 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CARD' | 'SIMULATED';
/** RECORDED: waiting for the vendor to confirm. Only CONFIRMED records count. */
export type PaymentRecordStatus = 'RECORDED' | 'CONFIRMED' | 'FAILED';

export const PAYMENT_KINDS: readonly PaymentKind[] = ['ADVANCE', 'INSTALMENT', 'FINAL'];
export const PAYMENT_METHODS: readonly PaymentMethod[] = ['UPI', 'BANK_TRANSFER', 'CASH', 'CARD', 'SIMULATED'];

export interface PaymentRecord {
  id: number;
  amount: number;
  kind: PaymentKind;
  method: PaymentMethod;
  status: PaymentRecordStatus;
  reference: string | null;
  note: string | null;
  paidAt: string | null;
  refundOfId: number | null;
  /** What can still be refunded from a confirmed payment (zero otherwise). */
  refundable: number;
  recordedBy: Party | null;
  demo: boolean;
  createdAt: string;
}

export interface BookingDetail {
  booking: Booking;
  /** Newest first. */
  quotations: Quotation[];
  /** Oldest first. */
  history: BookingHistoryEntry[];
  payments: PaymentRecord[];
  /**
   * Where to pay the vendor by UPI. Only the booking's customer gets it, only while a payment is
   * due, and only when the vendor (approved, not demo) has added a UPI ID.
   */
  upi?: UpiPayee;
}

/** The vendor's UPI ID and the name their UPI app should show. Eventora never sees the payment. */
export interface UpiPayee {
  upiId: string;
  payeeName: string;
}

export interface BookingMessage {
  id: number;
  mine: boolean;
  senderRole: Party | null;
  /** The customer's name or the vendor's business name. */
  senderName: string;
  body: string;
  createdAt: string;
  readAt: string | null;
}

/** Leave `packageId` empty to ask for a quotation. No times means the event's times. */
export interface CreateBookingRequest {
  eventId: number;
  vendorSlug: string;
  packageId: number | null;
  startTime: string | null;
  endTime: string | null;
  guestCount: number | null;
  note: string | null;
}

/** Line items, when given, must add up to `amount`; the advance can't exceed it. */
export interface QuotationRequest {
  amount: number;
  advanceAmount: number | null;
  validUntil: string;
  terms: string | null;
  lineItems: QuotationLineItem[];
}

export interface RecordPaymentRequest {
  amount: number;
  kind: PaymentKind;
  method: PaymentMethod;
  reference: string | null;
  note: string | null;
}

export interface RefundRequest {
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  note: string | null;
}

export interface BookingListParams {
  status?: BookingStatus;
  /** Customers only. Results are also filtered by event on the client. */
  eventId?: number;
  page?: number;
  size?: number;
}

// ---- Notifications and availability (Phase 3) ----

export interface AppNotification {
  id: number;
  type: string;
  title: string;
  body: string;
  /** An in-app path such as `/app/bookings/3`. */
  link: string | null;
  bookingId: number | null;
  read: boolean;
  createdAt: string;
}

/** A confirmed booking's time on a busy day. Both times are null for a whole-day booking. */
export interface BusySlot {
  startTime: string | null;
  endTime: string | null;
  allDay: boolean;
}

/** Only busy days are listed: blocked by the vendor, or with confirmed bookings. */
export interface BusyDay {
  date: string;
  blocked: boolean;
  booked: BusySlot[];
}

export interface VendorAvailability {
  vendorSlug: string;
  from: string;
  to: string;
  days: BusyDay[];
}

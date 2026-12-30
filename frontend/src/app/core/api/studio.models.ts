/**
 * Phase 5: the vendor's own tools (profile, photos, services and packages, calendar, earnings) and
 * verified reviews. These shapes are the contract in docs/PHASE5_API.md; the frontend was built
 * first, so a page whose endpoint is not live yet says so (see `isEndpointPending`).
 */
import {
  BusyDay,
  LocationPrecision,
  Page,
  PriceUnit,
  VendorCategory,
  VendorPackage,
  VerificationStatus,
} from './api.models';

// ---- Business profile ----

export const PROFILE_LIMITS = {
  businessName: 120,
  tagline: 160,
  description: 4000,
  city: 80,
  address: 300,
  phone: 20,
  email: 254,
  website: 300,
  instagram: 100,
  yearsInBusiness: 100,
  cancellationPolicy: 2000,
  serviceAreas: 20,
  categories: 6,
} as const;

/** The signed-in vendor's full profile. `address`, `phone` and `email` are private to the vendor. */
export interface VendorProfileForm {
  slug: string;
  verificationStatus: VerificationStatus;
  businessName: string;
  tagline: string | null;
  description: string | null;
  city: string;
  address: string | null;
  /** How the point looked up from `address` is shown on maps. */
  locationPrecision: LocationPrecision;
  phone: string | null;
  email: string | null;
  website: string | null;
  instagram: string | null;
  yearsInBusiness: number | null;
  primaryCategory: VendorCategory;
  /** Includes the primary category. */
  categories: VendorCategory[];
  /** Cities served besides the base city. */
  serviceAreas: string[];
  cancellationPolicy: string | null;
  /** Set from the photo gallery, not here. */
  coverImageUrl: string | null;
  demo: boolean;
  version: number;
  updatedAt: string;
}

/** Categories are sent as codes; `categories` includes `primaryCategory`. */
export interface VendorProfileRequest {
  businessName: string;
  tagline: string | null;
  description: string | null;
  city: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  instagram: string | null;
  yearsInBusiness: number | null;
  primaryCategory: string;
  categories: string[];
  serviceAreas: string[];
  cancellationPolicy: string | null;
  version: number;
  /** Optional: left out, the current choice stays. */
  locationPrecision?: LocationPrecision;
}

// ---- Photos ----

export const MEDIA_LIMITS = {
  maxPhotos: 24,
  /** Until an admin approves the business. */
  maxPhotosWaiting: 3,
  maxBytes: 5 * 1024 * 1024,
  types: ['image/jpeg', 'image/png', 'image/webp'] as readonly string[],
  caption: 140,
} as const;

export interface VendorMedia {
  id: number;
  url: string;
  caption: string | null;
  cover: boolean;
  width: number | null;
  height: number | null;
  sizeBytes: number;
  createdAt: string;
}

/** Upload progress (0–100) until the server answers with the saved photo. */
export type UploadEvent = { kind: 'progress'; percent: number } | { kind: 'done'; media: VendorMedia };

// ---- Services and packages ----

export const SERVICE_LIMITS = {
  services: 20,
  packagesPerService: 12,
  title: 120,
  description: 2000,
} as const;

export const PACKAGE_LIMITS = {
  name: 120,
  description: 2000,
  priceMin: 1,
  priceMax: 100_000_000,
  guestsMax: 100_000,
  durationMin: 0.5,
  durationMax: 999.5,
  inclusions: 20,
  inclusionLength: 120,
  extraCharges: 1000,
  cancellationPolicy: 2000,
} as const;

export const PRICE_UNITS: readonly PriceUnit[] = ['FIXED', 'PER_GUEST', 'PER_HOUR', 'PER_DAY'];

/** A package as its vendor sees it, including paused ones. */
export interface MyPackage extends VendorPackage {
  active: boolean;
}

export interface MyService {
  id: number;
  title: string;
  description: string | null;
  category: VendorCategory;
  active: boolean;
  /** Active and paused packages. */
  packages: MyPackage[];
}

export interface ServiceRequest {
  title: string;
  description: string | null;
  /** One of the vendor's own categories. */
  categoryCode: string;
  active: boolean;
}

export interface PackageRequest {
  serviceId: number;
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
  active: boolean;
}

// ---- Calendar ----

/** A busy day with the vendor's private note. */
export interface MyBusyDay extends BusyDay {
  note: string | null;
}

export interface MyAvailability {
  from: string;
  to: string;
  days: MyBusyDay[];
}

export const BLOCK_NOTE_MAX = 200;

// ---- Earnings ----

export interface VendorStatsTotals {
  /** Agreed amounts of confirmed and completed bookings dated in the year. */
  bookedValue: number;
  /** Confirmed payments minus refunds, by confirmation date. */
  received: number;
  /** Balance still due on confirmed and completed bookings. */
  outstanding: number;
  refunded: number;
}

export interface VendorStatsMonth {
  /** `YYYY-MM`. */
  month: string;
  bookedValue: number;
  received: number;
}

export interface VendorPipeline {
  requested: number;
  quoted: number;
  accepted: number;
  confirmed: number;
  completed: number;
  cancelled: number;
  rejected: number;
}

/** Worked out by the server (Java). The page only shows these figures. */
export interface VendorStats {
  year: number;
  totals: VendorStatsTotals;
  /** Always 12 entries, January first. */
  months: VendorStatsMonth[];
  pipeline: VendorPipeline;
  /** 0–1, or null before any request was answered. */
  conversionRate: number | null;
  averageBookingValue: number | null;
  rating: { average: number | null; count: number };
  demo: boolean;
}

// ---- Verified reviews ----

export const REVIEW_LIMITS = {
  title: 80,
  bodyMin: 20,
  bodyMax: 2000,
  reply: 1000,
} as const;

export interface ReviewReply {
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface Review {
  id: number;
  /** 1–5. */
  rating: number;
  title: string | null;
  body: string;
  /** First name and initial, e.g. "Asha V.". */
  customerName: string;
  /** The listed event type's code, so its name can follow the reader's language; null for the host's own type. */
  eventType?: string | null;
  eventTypeName: string;
  /** `YYYY-MM`. */
  eventMonth: string;
  /** Always true: only a completed booking can be reviewed. */
  verified: boolean;
  createdAt: string;
  reply: ReviewReply | null;
  demo: boolean;
}

export interface ReviewSummary {
  average: number | null;
  count: number;
  /** Five rows, 5 stars first. */
  distribution: { stars: number; count: number }[];
}

export interface ReviewPage {
  summary: ReviewSummary;
  reviews: Page<Review>;
}

export interface ReviewRequest {
  bookingId: number;
  rating: number;
  title: string | null;
  body: string;
}

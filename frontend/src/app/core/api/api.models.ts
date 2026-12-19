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
}

export interface LoginRequest {
  email: string;
  password: string;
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
  };
}

export interface UpdateProfileRequest {
  fullName?: string;
  /** An empty string clears the phone number. */
  phone?: string;
  /** Customers only. */
  city?: string;
  preferredLanguage?: Language;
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

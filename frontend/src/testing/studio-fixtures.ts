import { Booking, Page, VendorDashboard } from '../app/core/api/api.models';
import {
  MyPackage,
  MyService,
  Review,
  ReviewPage,
  VendorMedia,
  VendorProfileForm,
  VendorStats,
} from '../app/core/api/studio.models';
import { testCategory, testPackage } from './fixtures';

/** Phase 5 (vendor studio and reviews) objects for specs. Obviously fake on purpose. */

export function testPage<T>(items: T[], changes: Partial<Page<T>> = {}): Page<T> {
  return { items, page: 0, size: 10, totalItems: items.length, totalPages: items.length > 0 ? 1 : 0, ...changes };
}

export function testVendorDashboard(changes: Partial<VendorDashboard> = {}): VendorDashboard {
  return {
    businessName: 'Beat Bazaar DJs',
    slug: 'beat-bazaar',
    tagline: 'Sangeet nights that never stop',
    city: 'Delhi',
    verificationStatus: 'APPROVED',
    primaryCategory: testCategory('djs'),
    categories: [testCategory('djs'), testCategory('lighting')],
    serviceAreas: ['Gurugram', 'Noida'],
    startingPrice: 25_000,
    startingPriceUnit: 'FIXED',
    serviceCount: 1,
    packageCount: 2,
    demo: false,
    ...changes,
  };
}

export function testProfileForm(changes: Partial<VendorProfileForm> = {}): VendorProfileForm {
  return {
    slug: 'beat-bazaar',
    verificationStatus: 'APPROVED',
    businessName: 'Beat Bazaar DJs',
    tagline: 'Sangeet nights that never stop',
    description: 'Test description.',
    city: 'Delhi',
    address: '12 Test Street, Delhi',
    locationPrecision: 'AREA',
    phone: '9876500000',
    email: 'hello@beat-bazaar.test',
    website: 'https://beat-bazaar.test',
    instagram: 'beatbazaar',
    yearsInBusiness: 6,
    primaryCategory: testCategory('djs'),
    categories: [testCategory('djs'), testCategory('lighting')],
    serviceAreas: ['Gurugram', 'Noida'],
    cancellationPolicy: null,
    coverImageUrl: null,
    demo: false,
    version: 3,
    updatedAt: '2026-12-20T06:30:00Z',
    ...changes,
  };
}

export function testMedia(id: number, changes: Partial<VendorMedia> = {}): VendorMedia {
  return {
    id,
    url: `/media/test-${id}.webp`,
    caption: null,
    cover: id === 1,
    width: 1600,
    height: 1067,
    sizeBytes: 240_000,
    createdAt: '2026-12-20T06:30:00Z',
    ...changes,
  };
}

export function testMyPackage(id: number, changes: Partial<MyPackage> = {}): MyPackage {
  return { ...testPackage(id), demo: false, active: true, ...changes };
}

export function testMyService(id: number, changes: Partial<MyService> = {}): MyService {
  return {
    id,
    title: `Service ${id}`,
    description: null,
    category: testCategory('djs'),
    active: true,
    packages: [testMyPackage(id * 10 + 1), testMyPackage(id * 10 + 2, { price: 40_000 })],
    ...changes,
  };
}

export function testStats(changes: Partial<VendorStats> = {}): VendorStats {
  return {
    year: 2026,
    totals: { bookedValue: 90_000, received: 30_000, outstanding: 60_000, refunded: 0 },
    months: Array.from({ length: 12 }, (_, i) => ({
      month: `2026-${String(i + 1).padStart(2, '0')}`,
      bookedValue: i === 11 ? 90_000 : 0,
      received: i === 11 ? 30_000 : 0,
    })),
    pipeline: { requested: 4, quoted: 2, accepted: 1, confirmed: 2, completed: 1, cancelled: 1, rejected: 1 },
    conversionRate: 0.5,
    averageBookingValue: 30_000,
    rating: { average: 4.5, count: 2 },
    demo: false,
    ...changes,
  };
}

export function testReview(id: number, changes: Partial<Review> = {}): Review {
  return {
    id,
    rating: 5,
    title: 'Dance floor was full all night',
    body: 'Test review body that is long enough to count.',
    customerName: 'Asha V.',
    eventTypeName: 'Sangeet',
    eventMonth: '2026-11',
    verified: true,
    createdAt: '2026-12-01T06:30:00Z',
    reply: null,
    demo: false,
    ...changes,
  };
}

export function testReviewPage(reviews: Review[] = [testReview(1), testReview(2, { rating: 4 })]): ReviewPage {
  const count = reviews.length;
  const average = count ? reviews.reduce((s, r) => s + r.rating, 0) / count : null;
  return {
    summary: {
      average,
      count,
      distribution: [5, 4, 3, 2, 1].map((stars) => ({ stars, count: reviews.filter((r) => r.rating === stars).length })),
    },
    reviews: testPage(reviews),
  };
}

/** A vendor-side booking (a quotation request with a package). */
export function testBooking(id: number, changes: Partial<Booking> = {}): Booking {
  return {
    id,
    bookingRef: `EVB-2027-00${id}`,
    status: 'REQUESTED',
    paymentStatus: 'NOT_REQUIRED',
    event: {
      id: 1,
      title: "Asha's Sangeet",
      eventType: 'sangeet',
      eventTypeName: 'Sangeet',
      customCategoryName: null,
      eventDate: '2027-01-09',
      city: 'Delhi',
      guestCount: 120,
    },
    vendor: {
      slug: 'beat-bazaar',
      businessName: 'Beat Bazaar DJs',
      city: 'Delhi',
      coverImageUrl: null,
      primaryCategory: testCategory('djs'),
      demo: false,
    },
    customer: { name: 'Asha Verma' },
    servicePackage: { id: 12, name: 'Sangeet Starter', price: 25_000, priceUnit: 'FIXED' },
    startAt: '2027-01-09T12:30:00Z',
    endAt: '2027-01-09T17:30:00Z',
    allDay: false,
    date: '2027-01-09',
    startTime: '18:00:00',
    endTime: '23:00:00',
    guestCount: 150,
    estimatedAmount: 25_000,
    agreedAmount: null,
    advanceAmount: null,
    amountPaid: 0,
    amountRefunded: 0,
    balanceDue: null,
    customerNote: null,
    rejectionReason: null,
    cancelledBy: null,
    cancelReason: null,
    confirmedAt: null,
    completedAt: null,
    cancelledAt: null,
    unreadMessages: 0,
    actions: ['MESSAGE'],
    demo: false,
    createdAt: '2026-12-20T06:30:00Z',
    updatedAt: '2026-12-20T06:30:00Z',
    ...changes,
  };
}

import {
  ComparedPackage,
  EventCategory,
  Favourite,
  VendorCard,
  VendorCategory,
  VendorDetail,
  VendorPackage,
} from '../app/core/api/api.models';

/** Small, obviously fake API objects for specs. */

export function testCategory(code = 'djs', changes: Partial<VendorCategory> = {}): VendorCategory {
  return { code, name: code.toUpperCase(), description: `About ${code}.`, icon: 'speaker', imageUrl: null, ...changes };
}

export function testEventCategory(code = 'sangeet', changes: Partial<EventCategory> = {}): EventCategory {
  return {
    code,
    group: 'WEDDING',
    name: 'Sangeet',
    description: 'Music and dance night.',
    icon: 'eighth-notes',
    imageUrl: null,
    trending: false,
    ...changes,
  };
}

export function testVendorCard(slug = 'beat-bazaar', changes: Partial<VendorCard> = {}): VendorCard {
  return {
    slug,
    businessName: 'Beat Bazaar DJs',
    tagline: 'Dance floors that stay full.',
    city: 'Delhi',
    primaryCategory: testCategory('djs'),
    startingPrice: 25_000,
    startingPriceUnit: 'FIXED',
    featured: false,
    ratingAvg: null,
    reviewCount: 0,
    coverImageUrl: null,
    demo: true,
    ...changes,
  };
}

export function testFavourite(slug: string, savedAt: string, changes: Partial<VendorCard> = {}): Favourite {
  return { vendor: testVendorCard(slug, changes), savedAt };
}

export function testPackage(id: number, changes: Partial<VendorPackage> = {}): VendorPackage {
  return {
    id,
    name: `Package ${id}`,
    description: null,
    price: 25_000,
    priceUnit: 'FIXED',
    minGuests: 50,
    maxGuests: 300,
    durationHours: 5,
    inclusions: ['DJ console', 'Sound system'],
    extraCharges: null,
    cancellationPolicy: null,
    demo: true,
    ...changes,
  };
}

export function testComparedPackage(id: number, changes: Partial<ComparedPackage> = {}): ComparedPackage {
  return {
    ...testPackage(id),
    serviceTitle: 'Wedding DJ',
    category: testCategory('djs'),
    vendor: testVendorCard('beat-bazaar'),
    ...changes,
  };
}

export function testVendorDetail(changes: Partial<VendorDetail> = {}): VendorDetail {
  return {
    slug: 'beat-bazaar',
    businessName: 'Beat Bazaar DJs',
    tagline: 'Dance floors that stay full.',
    description: 'Wedding and sangeet DJs.',
    city: 'Delhi',
    serviceAreas: ['Delhi', 'Gurugram'],
    primaryCategory: testCategory('djs'),
    categories: [testCategory('djs')],
    yearsInBusiness: 6,
    website: 'beatbazaar.example',
    instagram: '@beatbazaar',
    startingPrice: 25_000,
    startingPriceUnit: 'FIXED',
    featured: false,
    ratingAvg: null,
    reviewCount: 0,
    coverImageUrl: null,
    logoUrl: null,
    cancellationPolicy: 'Full refund up to 30 days before.',
    services: [
      {
        id: 1,
        title: 'Wedding DJ',
        description: null,
        category: testCategory('djs'),
        packages: [testPackage(12, { name: 'Sangeet Starter' }), testPackage(13, { name: 'Full Night', price: 60_000 })],
      },
    ],
    demo: true,
    ...changes,
  };
}

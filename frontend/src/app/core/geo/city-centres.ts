export interface LatLng {
  lat: number;
  lng: number;
}

/**
 * How far an approximate city area reaches from its centre, in metres. A city-wide circle, never
 * an address: the map labels it "approximate city area".
 */
export const CITY_AREA_RADIUS_M = 12_000;

/** How far an `AREA` vendor location reaches: a neighbourhood, never a street address. */
export const AREA_LOCATION_RADIUS_M = 1_500;

/**
 * Public, approximate centres of Indian cities, used to show which cities a vendor works in until
 * the server sends real coordinates (`location` on a vendor). Keys are lower case.
 */
const CENTRES: Readonly<Record<string, LatLng>> = {
  agra: { lat: 27.1767, lng: 78.0081 },
  ahmedabad: { lat: 23.0225, lng: 72.5714 },
  amritsar: { lat: 31.634, lng: 74.8723 },
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  bhopal: { lat: 23.2599, lng: 77.4126 },
  bhubaneswar: { lat: 20.2961, lng: 85.8245 },
  chandigarh: { lat: 30.7333, lng: 76.7794 },
  chennai: { lat: 13.0827, lng: 80.2707 },
  coimbatore: { lat: 11.0168, lng: 76.9558 },
  dehradun: { lat: 30.3165, lng: 78.0322 },
  delhi: { lat: 28.6139, lng: 77.209 },
  faridabad: { lat: 28.4089, lng: 77.3178 },
  ghaziabad: { lat: 28.6692, lng: 77.4538 },
  gurugram: { lat: 28.4595, lng: 77.0266 },
  guwahati: { lat: 26.1445, lng: 91.7362 },
  howrah: { lat: 22.5958, lng: 88.2636 },
  hyderabad: { lat: 17.385, lng: 78.4867 },
  indore: { lat: 22.7196, lng: 75.8577 },
  jaipur: { lat: 26.9124, lng: 75.7873 },
  jodhpur: { lat: 26.2389, lng: 73.0243 },
  kanpur: { lat: 26.4499, lng: 80.3319 },
  kochi: { lat: 9.9312, lng: 76.2673 },
  kolkata: { lat: 22.5726, lng: 88.3639 },
  lucknow: { lat: 26.8467, lng: 80.9462 },
  madurai: { lat: 9.9252, lng: 78.1198 },
  mangaluru: { lat: 12.9141, lng: 74.856 },
  mohali: { lat: 30.7046, lng: 76.7179 },
  mumbai: { lat: 19.076, lng: 72.8777 },
  mysuru: { lat: 12.2958, lng: 76.6394 },
  nagpur: { lat: 21.1458, lng: 79.0882 },
  nashik: { lat: 19.9975, lng: 73.7898 },
  'navi mumbai': { lat: 19.033, lng: 73.0297 },
  noida: { lat: 28.5355, lng: 77.391 },
  panchkula: { lat: 30.6942, lng: 76.8606 },
  patna: { lat: 25.5941, lng: 85.1376 },
  pune: { lat: 18.5204, lng: 73.8567 },
  raipur: { lat: 21.2514, lng: 81.6296 },
  rajkot: { lat: 22.3039, lng: 70.8022 },
  ranchi: { lat: 23.3441, lng: 85.3096 },
  secunderabad: { lat: 17.4399, lng: 78.4983 },
  surat: { lat: 21.1702, lng: 72.8311 },
  thane: { lat: 19.2183, lng: 72.9781 },
  thiruvananthapuram: { lat: 8.5241, lng: 76.9366 },
  udaipur: { lat: 24.5854, lng: 73.7125 },
  vadodara: { lat: 22.3072, lng: 73.1812 },
  varanasi: { lat: 25.3176, lng: 82.9739 },
  visakhapatnam: { lat: 17.6868, lng: 83.2185 },
};

/** Older or other common spellings, mapped to the key above. */
const ALIASES: Readonly<Record<string, string>> = {
  bangalore: 'bengaluru',
  bombay: 'mumbai',
  calcutta: 'kolkata',
  cochin: 'kochi',
  gurgaon: 'gurugram',
  madras: 'chennai',
  mysore: 'mysuru',
  mangalore: 'mangaluru',
  'new delhi': 'delhi',
  trivandrum: 'thiruvananthapuram',
  vizag: 'visakhapatnam',
  baroda: 'vadodara',
};

/** Lower case, single spaces, and today's name for an old one ("Bangalore" becomes "bengaluru"). */
function cityKey(name: string | null | undefined): string {
  const key = (name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  // Own keys only, so a name like "constructor" never matches an object built-in.
  return Object.hasOwn(ALIASES, key) ? ALIASES[key] : key;
}

/** The approximate centre of a city by name, ignoring case and extra spaces; null when unknown. */
export function cityCentre(name: string | null | undefined): LatLng | null {
  const key = cityKey(name);
  return key && Object.hasOwn(CENTRES, key) ? CENTRES[key] : null;
}

/** True when two city names mean the same place ("Bangalore" and "bengaluru "). */
export function sameCity(a: string, b: string): boolean {
  return cityKey(a) === cityKey(b);
}

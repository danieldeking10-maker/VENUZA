import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AppNotification,
  AuditLogEntry,
  Booking,
  OwnerSubscription,
  Venue,
  VenuzaDatabase,
  VerificationBotCheck,
  VerificationBotReport,
  VerifiedReview,
} from '../src/types/venuza.js';
import {
  LOCKING_BOOKING_STATUSES,
  normalizeProtectionDatabase,
} from './protection.js';

const DATA_DIR = process.env.VERCEL
  ? '/tmp/venuza-data'
  : path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'venuza-db.json');
const SEED_DB_PATH = path.resolve(process.cwd(), 'data', 'venuza-db.json');
const SUPABASE_TABLE = 'venuza_app_state';
const PROOF_BUCKET = 'booking-proofs';

function getSupabaseClient(): SupabaseClient | null {
  const url = (
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL
  )?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function assertSupabaseSuccess(
  operation: string,
  result: { error: { message: string; code?: string } | null },
): void {
  if (result.error) {
    const failure = new Error(`Supabase ${operation} failed: ${result.error.message}`);
    failure.name = 'SupabasePersistenceError';
    Object.assign(failure, { code: result.error.code });
    throw failure;
  }
}

export function runVerificationBot(
  input: {
    name: string;
    description: string;
    country: string;
    region: string;
    city: string;
    address: string;
    capacity: number;
    bookingCharge: number;
    planningContact: { name: string; phone: string; email: string };
    images: {
      interior: string;
      exterior: string;
      surroundings: string;
      gallery?: Array<{ id: string; url: string; angle: string; caption: string }>;
    };
    coordinates: { lat: number; lng: number };
  },
  existingVenues: Venue[],
): VerificationBotReport {
  const checks: VerificationBotCheck[] = [];

  const fieldsComplete =
    input.name.trim().length >= 3 &&
    input.description.trim().length >= 25 &&
    input.address.trim().length >= 5 &&
    input.capacity >= 10 &&
    input.bookingCharge > 0 &&
    input.planningContact.phone.trim().length >= 7 &&
    input.planningContact.email.includes('@');

  checks.push({
    label: 'Profile & Contact Completeness',
    passed: fieldsComplete,
    detail: fieldsComplete
      ? 'All mandatory specifications, pricing, and planning contacts verified.'
      : 'Incomplete description, pricing, or planning contact details.',
  });

  const validLocation =
    Boolean(input.country && input.region && input.city) &&
    Number.isFinite(input.coordinates.lat) &&
    Number.isFinite(input.coordinates.lng);

  checks.push({
    label: 'Geolocation & Map Pin Verification',
    passed: validLocation,
    detail: validLocation
      ? `Pin resolved in ${input.city}, ${input.region} (${input.country}).`
      : 'Invalid coordinates or missing regional hierarchy.',
  });

  const galleryCount = Array.isArray(input.images?.gallery)
    ? input.images.gallery.filter((g) => Boolean(g?.url)).length
    : 0;
  const fallbackCount = [
    input.images?.interior,
    input.images?.exterior,
    input.images?.surroundings,
  ].filter(Boolean).length;
  const photoCount = galleryCount > 0 ? galleryCount : fallbackCount;
  const validImages = photoCount >= 1;

  checks.push({
    label: 'Venue Photography & Media Integrity',
    passed: validImages,
    detail: validImages
      ? photoCount > 1
        ? `${photoCount} venue photographs verified (animated slideshow enabled).`
        : '1 venue photograph verified (single showcase frame).'
      : 'Missing required venue photograph (upload at least 1 picture).',
  });

  const duplicate = existingVenues.some(
    (v) =>
      v.name.trim().toLowerCase() === input.name.trim().toLowerCase() &&
      v.city.trim().toLowerCase() === input.city.trim().toLowerCase(),
  );

  checks.push({
    label: 'Duplicate Listing Scan',
    passed: !duplicate,
    detail: duplicate
      ? `Potential duplicate found with identical name in ${input.city}.`
      : 'No duplicate centre found in this municipality.',
  });

  const passedCount = checks.filter((c) => c.passed).length;
  const score = Math.round((passedCount / checks.length) * 100);
  const allPassed = passedCount === checks.length;

  return {
    recommendation: allPassed ? 'recommend_approval' : 'flag_for_review',
    score,
    summary: allPassed
      ? 'Automated bot verified all 4 integrity checks. Recommended for immediate admin approval.'
      : `Bot flagged ${checks.length - passedCount} check(s) for closer administrator review.`,
    checks,
    checkedAt: new Date().toISOString(),
  };
}

function getUpcomingDate(daysAhead: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toISOString().slice(0, 10);
}

function createSeedDatabase(): VenuzaDatabase {
  const buildReceiptSvg = (
    header: string,
    txnId: string,
    recipient: string,
    amountLabel: string,
    statusLabel: string,
    statusColor: string,
  ) =>
    `data:image/svg+xml;utf8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="240" viewBox="0 0 420 240">
      <rect width="420" height="240" rx="16" fill="#0f1229"/>
      <rect x="16" y="16" width="388" height="208" rx="12" fill="#171b3a" stroke="#f5c04a" stroke-opacity="0.4"/>
      <text x="36" y="54" fill="#f5c04a" font-family="sans-serif" font-size="14" font-weight="700">${header}</text>
      <text x="36" y="88" fill="#ffffff" font-family="monospace" font-size="13">TXN ID: ${txnId}</text>
      <text x="36" y="116" fill="#c5cae3" font-family="sans-serif" font-size="13">Recipient: ${recipient}</text>
      <text x="36" y="144" fill="#c5cae3" font-family="sans-serif" font-size="13">Amount Paid: ${amountLabel}</text>
      <text x="36" y="172" fill="${statusColor}" font-family="sans-serif" font-size="13" font-weight="600">Status: ${statusLabel}</text>
      <text x="36" y="202" fill="#848ab0" font-family="monospace" font-size="11">Verified Electronic Payment Slip</text>
    </svg>`,
    )}`;

  const venues: Venue[] = [
    {
      id: 'ven-accra-aurum',
      name: 'Aurum Grand Dome',
      description:
        'Flagship convention ballroom and gala hall in East Legon featuring a 14-metre acoustic dome ceiling, dual concert lighting rigs, VIP bridal and speaker suites, and 650-car underground valet.',
      country: 'Ghana',
      region: 'Greater Accra',
      city: 'Accra',
      address: '18 Ambassadorial Enclave, East Legon, Accra',
      coordinates: { lat: 5.6355, lng: -0.1583, mapX: 54, mapY: 42 },
      capacity: 1200,
      eventTypes: ['Conferences', 'Weddings', 'Shows', 'Parties'],
      facilities: [
        'Line-Array Concert Audio',
        'Dual 500kVA Backup Generators',
        '4K LED Stage Wall',
        'VIP Green Rooms',
        'Valet Parking (400+)',
        'Industrial Kitchen',
      ],
      bookingCharge: 18500,
      currency: 'GHS',
      planningContact: {
        name: 'Kwame Mensah-Bonsu',
        phone: '+233 24 881 4920',
        email: 'events@aurumgrand.gh',
        momoNumber: '024 881 4920 (Merchant: AURUM)',
        momoNetwork: 'MTN MoMo',
        bankAccount: 'Ecobank Ghana · 1441002938411',
      },
      visualTheme: 'grand_ballroom',
      images: {
        interior: '/src/assets/images/aurum-interior.jpg',
        exterior: '/src/assets/images/aurum-exterior.jpg',
        surroundings: '/src/assets/images/aurum-surroundings.jpg',
        gallery: [
          {
            id: 'aurum-1',
            url: '/src/assets/images/aurum-interior.jpg',
            angle: 'interior',
            caption: 'Grand Acoustic Dome & Main Gala Floor',
          },
          {
            id: 'aurum-2',
            url: '/src/assets/images/aurum-exterior.jpg',
            angle: 'exterior',
            caption: 'Cantilevered Arrival Facade & Reflecting Plaza',
          },
          {
            id: 'aurum-3',
            url: '/src/assets/images/aurum-surroundings.jpg',
            angle: 'surroundings',
            caption: 'East Legon Botanical Promenade & Valet Loop',
          },
          {
            id: 'aurum-4',
            url: '/src/assets/images/aurum-stage.jpg',
            angle: 'interior',
            caption: 'Keynote & Concert Stage Production Configuration',
          },
        ],
      },
      bookedDates: [getUpcomingDate(3), getUpcomingDate(7), getUpcomingDate(12)],
      status: 'approved',
      botReport: {
        recommendation: 'recommend_approval',
        score: 100,
        summary: 'All 4 automated checks passed. Verified hospitality property.',
        checks: [
          { label: 'Profile & Contact Completeness', passed: true, detail: 'Complete specs and Ghana contact verified.' },
          { label: 'Geolocation & Map Pin Verification', passed: true, detail: 'East Legon, Accra pin matched.' },
          { label: 'Interior & Exterior Media Integrity', passed: true, detail: 'Interior, exterior, and surroundings verified.' },
          { label: 'Duplicate Listing Scan', passed: true, detail: 'Unique listing in Greater Accra.' },
        ],
        checkedAt: '2026-10-12T09:00:00Z',
      },
      rating: 4.9,
      reviewCount: 28,
      ownerId: 'owner-demo',
      ownerName: 'Kwame Mensah-Bonsu',
      createdAt: '2026-10-12T09:00:00Z',
    },
    {
      id: 'ven-accra-osu-pavilion',
      name: 'Osu Glass Pavilion',
      description:
        'Floor-to-ceiling architectural glass pavilion steps from Independence Avenue. Ideal for product launches, diplomatic receptions, and executive summits with landscaped reflecting courtyard.',
      country: 'Ghana',
      region: 'Greater Accra',
      city: 'Accra',
      address: '42 Cantonments Crescent, Osu, Accra',
      coordinates: { lat: 5.5608, lng: -0.1791, mapX: 38, mapY: 64 },
      capacity: 480,
      eventTypes: ['Conferences', 'Weddings', 'Parties'],
      facilities: [
        'Climate-Controlled Glass Hall',
        'Backup Generator',
        'High-Speed Fiber Wi-Fi',
        'Reflecting Pool Terrace',
        'Catering Prep Pantry',
      ],
      bookingCharge: 12000,
      currency: 'GHS',
      planningContact: {
        name: 'Abena Boateng',
        phone: '+233 20 442 7105',
        email: 'bookings@osupavilion.gh',
        momoNumber: '020 442 7105 (Telecel Merchant)',
        momoNetwork: 'Telecel Cash',
        bankAccount: 'Stanbic Bank Ghana · 904000817261',
      },
      visualTheme: 'glass_pavilion',
      images: {
        interior: '/src/assets/images/osu-interior.jpg',
        exterior: '/src/assets/images/osu-exterior.jpg',
        surroundings: '/src/assets/images/osu-surroundings.jpg',
        gallery: [
          {
            id: 'osu-1',
            url: '/src/assets/images/osu-interior.jpg',
            angle: 'interior',
            caption: 'Floor-to-Ceiling Glass Reception Atrium',
          },
          {
            id: 'osu-2',
            url: '/src/assets/images/osu-exterior.jpg',
            angle: 'exterior',
            caption: 'Twilight Cantonments Glass Pavilion Elevation',
          },
          {
            id: 'osu-3',
            url: '/src/assets/images/osu-surroundings.jpg',
            angle: 'surroundings',
            caption: 'Reflecting Water Court & Terrace Gardens',
          },
        ],
      },
      bookedDates: [getUpcomingDate(2), getUpcomingDate(9)],
      status: 'approved',
      botReport: {
        recommendation: 'recommend_approval',
        score: 100,
        summary: 'All 4 automated checks passed.',
        checks: [
          { label: 'Profile & Contact Completeness', passed: true, detail: 'Complete profile.' },
          { label: 'Geolocation & Map Pin Verification', passed: true, detail: 'Osu, Accra coordinates verified.' },
          { label: 'Interior & Exterior Media Integrity', passed: true, detail: 'All media angles supplied.' },
          { label: 'Duplicate Listing Scan', passed: true, detail: 'No duplicates.' },
        ],
        checkedAt: '2026-10-18T11:30:00Z',
      },
      rating: 4.8,
      reviewCount: 19,
      ownerId: 'owner-2',
      ownerName: 'Abena Boateng',
      createdAt: '2026-10-18T11:30:00Z',
    },
    {
      id: 'ven-kumasi-royal',
      name: 'Manhyia Heritage Amphitheatre',
      description:
        'Premier Ashanti regional performing arts auditorium and banquet courtyard in Kumasi. Features tiered oak acoustic seating, live broadcast booths, and manicured royal gardens.',
      country: 'Ghana',
      region: 'Ashanti',
      city: 'Kumasi',
      address: '9 Royal Ridge Boulevard, Nhyiaeso, Kumasi',
      coordinates: { lat: 6.6885, lng: -1.6244, mapX: 49, mapY: 51 },
      capacity: 950,
      eventTypes: ['Shows', 'Conferences', 'Weddings'],
      facilities: [
        'Tiered Auditorium Seating',
        'Stage Truss & Spotlights',
        'Backup Generator',
        'Outdoor Marquee Lawn',
        'Security Perimeter',
      ],
      bookingCharge: 9800,
      currency: 'GHS',
      planningContact: {
        name: 'Nana Yaw Osei',
        phone: '+233 54 319 8821',
        email: 'desk@manhyiaheritage.gh',
        momoNumber: '054 319 8821',
        momoNetwork: 'MTN MoMo',
        bankAccount: 'GCB Bank · 601118004291',
      },
      visualTheme: 'auditorium_stage',
      images: {
        interior: '/src/assets/images/kumasi-interior.jpg',
        exterior: '/src/assets/images/kumasi-exterior.jpg',
        surroundings: '/src/assets/images/kumasi-surroundings.jpg',
        gallery: [
          {
            id: 'kumasi-2',
            url: '/src/assets/images/kumasi-exterior.jpg',
            angle: 'exterior',
            caption: 'Royal Ridge Colonnade & Main Entrance',
          },
          {
            id: 'kumasi-3',
            url: '/src/assets/images/kumasi-surroundings.jpg',
            angle: 'surroundings',
            caption: 'Manicured Outdoor Marquee Lawn & Grounds',
          },
          {
            id: 'kumasi-1',
            url: '/src/assets/images/kumasi-interior.jpg',
            angle: 'interior',
            caption: 'Ashanti-inspired sculptural detail in the heritage foyer',
          },
        ],
      },
      bookedDates: [getUpcomingDate(5), getUpcomingDate(14)],
      status: 'approved',
      botReport: {
        recommendation: 'recommend_approval',
        score: 100,
        summary: 'Verified Kumasi venue ready for booking.',
        checks: [
          { label: 'Profile & Contact Completeness', passed: true, detail: 'Verified.' },
          { label: 'Geolocation & Map Pin Verification', passed: true, detail: 'Nhyiaeso, Kumasi.' },
          { label: 'Interior & Exterior Media Integrity', passed: true, detail: 'Verified.' },
          { label: 'Duplicate Listing Scan', passed: true, detail: 'Unique.' },
        ],
        checkedAt: '2026-10-20T14:00:00Z',
      },
      rating: 4.7,
      reviewCount: 15,
      ownerId: 'owner-3',
      ownerName: 'Nana Yaw Osei',
      createdAt: '2026-10-20T14:00:00Z',
    },
    {
      id: 'ven-lagos-eko-sky',
      name: 'Victoria Island Skyline Terrace',
      description:
        'Elevated rooftop event centre and indoor glass lounge overlooking the Atlantic coastline in Victoria Island, Lagos. Designed for awards nights, concerts, and upscale brand showcases.',
      country: 'Nigeria',
      region: 'Lagos',
      city: 'Victoria Island',
      address: '14 Adeola Odeku Street, Victoria Island, Lagos',
      coordinates: { lat: 6.4281, lng: 3.4219, mapX: 66, mapY: 36 },
      capacity: 700,
      eventTypes: ['Shows', 'Parties', 'Weddings'],
      facilities: [
        'Open-Air Skyline Deck',
        'Retractable Acoustic Roof',
        'VIP Bottle & Lounge Pods',
        'Dedicated Sound Engineer',
        'Valet Arrival',
      ],
      bookingCharge: 3800000,
      currency: 'NGN',
      planningContact: {
        name: 'Tunde Adeyemi',
        phone: '+234 803 412 9088',
        email: 'events@viskyline.ng',
        momoNumber: 'Bank Transfer Preferred',
        momoNetwork: 'MTN MoMo',
        bankAccount: 'GTBank Nigeria · 0129384712',
      },
      visualTheme: 'rooftop_terrace',
      images: {
        interior: '/src/assets/images/lagos-interior.jpg',
        exterior: '/src/assets/images/lagos-exterior.jpg',
        surroundings: '/src/assets/images/lagos-surroundings.jpg',
        gallery: [
          {
            id: 'lagos-1',
            url: '/src/assets/images/lagos-interior.jpg',
            angle: 'interior',
            caption: 'Glass Lounge & Retractable Acoustic Canopy',
          },
          {
            id: 'lagos-2',
            url: '/src/assets/images/lagos-exterior.jpg',
            angle: 'exterior',
            caption: 'Victoria Island Skyline Terrace Pavilion',
          },
          {
            id: 'lagos-3',
            url: '/src/assets/images/lagos-surroundings.jpg',
            angle: 'surroundings',
            caption: 'Atlantic Horizon Deck & Valet Approach',
          },
        ],
      },
      bookedDates: [getUpcomingDate(4), getUpcomingDate(10)],
      status: 'approved',
      botReport: {
        recommendation: 'recommend_approval',
        score: 100,
        summary: 'Verified Victoria Island property.',
        checks: [
          { label: 'Profile & Contact Completeness', passed: true, detail: 'Verified.' },
          { label: 'Geolocation & Map Pin Verification', passed: true, detail: 'Lagos pin valid.' },
          { label: 'Interior & Exterior Media Integrity', passed: true, detail: 'Verified.' },
          { label: 'Duplicate Listing Scan', passed: true, detail: 'Unique.' },
        ],
        checkedAt: '2026-10-24T10:15:00Z',
      },
      rating: 4.9,
      reviewCount: 34,
      ownerId: 'owner-4',
      ownerName: 'Tunde Adeyemi',
      createdAt: '2026-10-24T10:15:00Z',
    },
    {
      id: 'ven-london-meridian',
      name: 'The Meridian Conservatory',
      description:
        'Historic limestone courtyard and contemporary glass conservatory in Kensington, London. Equipped for international conferences, symposia, and black-tie galas.',
      country: 'United Kingdom',
      region: 'Greater London',
      city: 'London',
      address: '88 Cromwell Gardens, Kensington, London SW7',
      coordinates: { lat: 51.4962, lng: -0.1749, mapX: 44, mapY: 44 },
      capacity: 600,
      eventTypes: ['Conferences', 'Weddings', 'Parties'],
      facilities: [
        'Simultaneous Translation Booths',
        'Steinway Concert Grand',
        'Botanical Glass Courtyard',
        'Broadcast Fiber Uplink',
        'Step-Free Access',
      ],
      bookingCharge: 6400,
      currency: 'GBP',
      planningContact: {
        name: 'Charlotte Vance',
        phone: '+44 20 7946 0821',
        email: 'concierge@meridianlondon.co.uk',
        momoNumber: 'UK Faster Payments / IBAN',
        momoNetwork: 'MTN MoMo',
        bankAccount: 'Barclays UK · Sort 20-41-55 · 88392011',
      },
      visualTheme: 'courtyard_garden',
      images: {
        interior: '/src/assets/images/london-interior.jpg',
        exterior: '/src/assets/images/london-exterior.jpg',
        surroundings: '/src/assets/images/london-surroundings.jpg',
        gallery: [
          {
            id: 'london-1',
            url: '/src/assets/images/london-interior.jpg',
            angle: 'interior',
            caption: 'Botanical Glass Conservatory Banquet Hall',
          },
          {
            id: 'london-2',
            url: '/src/assets/images/london-exterior.jpg',
            angle: 'exterior',
            caption: 'Kensington Limestone Portico & Facade',
          },
          {
            id: 'london-3',
            url: '/src/assets/images/london-surroundings.jpg',
            angle: 'surroundings',
            caption: 'Illuminated Limestone Courtyard Garden',
          },
        ],
      },
      bookedDates: [getUpcomingDate(6), getUpcomingDate(11)],
      status: 'approved',
      botReport: {
        recommendation: 'recommend_approval',
        score: 100,
        summary: 'All checks passed.',
        checks: [
          { label: 'Profile & Contact Completeness', passed: true, detail: 'Verified.' },
          { label: 'Geolocation & Map Pin Verification', passed: true, detail: 'Kensington SW7.' },
          { label: 'Interior & Exterior Media Integrity', passed: true, detail: 'Verified.' },
          { label: 'Duplicate Listing Scan', passed: true, detail: 'Unique.' },
        ],
        checkedAt: '2026-10-28T16:40:00Z',
      },
      rating: 4.95,
      reviewCount: 41,
      ownerId: 'owner-5',
      ownerName: 'Charlotte Vance',
      createdAt: '2026-10-28T16:40:00Z',
    },
    {
      id: 'ven-pending-takoradi',
      name: 'Sekondi Harbour Convention Hall',
      description:
        'Newly commissioned waterfront conference hall in Takoradi with panoramic harbour deck, breakout rooms, and full AV production.',
      country: 'Ghana',
      region: 'Western Region',
      city: 'Takoradi',
      address: '3 Harbour View Drive, Takoradi',
      coordinates: { lat: 4.8845, lng: -1.7554, mapX: 30, mapY: 74 },
      capacity: 550,
      eventTypes: ['Conference', 'Corporate Summit', 'Concert & Show'],
      facilities: ['Harbour Deck', 'Backup Generator', 'Projector Array', 'VIP Lounge'],
      bookingCharge: 8200,
      currency: 'GHS',
      planningContact: {
        name: 'Kojo Quayson',
        phone: '+233 24 662 1190',
        email: 'kojo@sekondihall.gh',
        momoNumber: '024 662 1190',
        momoNetwork: 'MTN MoMo',
        bankAccount: 'Fidelity Bank Ghana · 10500928371',
      },
      visualTheme: 'glass_pavilion',
      images: {
        interior: '/src/assets/images/takoradi-interior.jpg',
        exterior: '/src/assets/images/takoradi-exterior.jpg',
        surroundings: '/src/assets/images/takoradi-surroundings.jpg',
        gallery: [
          {
            id: 'takoradi-2',
            url: '/src/assets/images/takoradi-exterior.jpg',
            angle: 'exterior',
            caption: 'Waterfront Convention Centre Facade',
          },
          {
            id: 'takoradi-3',
            url: '/src/assets/images/takoradi-surroundings.jpg',
            angle: 'surroundings',
            caption: 'Sekondi Harbour Promenade & Sunset Deck',
          },
          {
            id: 'takoradi-1',
            url: '/src/assets/images/takoradi-interior.jpg',
            angle: 'surroundings',
            caption: 'Palm-lined garden approach to the waterfront hall',
          },
        ],
      },
      bookedDates: [],
      status: 'pending_approval',
      botReport: {
        recommendation: 'recommend_approval',
        score: 100,
        summary: 'Automated bot verified all 4 integrity checks. Recommended for immediate admin approval.',
        checks: [
          { label: 'Profile & Contact Completeness', passed: true, detail: 'All fields and Ghana MoMo details valid.' },
          { label: 'Geolocation & Map Pin Verification', passed: true, detail: 'Takoradi, Western Region matched.' },
          { label: 'Interior & Exterior Media Integrity', passed: true, detail: 'Waterfront exterior and landscaped approach photos are available.' },
          { label: 'Duplicate Listing Scan', passed: true, detail: 'No duplicate centre found in Takoradi.' },
        ],
        checkedAt: new Date().toISOString(),
      },
      rating: 0,
      reviewCount: 0,
      ownerId: 'owner-demo',
      ownerName: 'Kojo Quayson',
      createdAt: new Date().toISOString(),
    },
  ];

  const bookings = [
    {
      id: 'bkg-101',
      venueId: 'ven-accra-aurum',
      venueName: 'Aurum Grand Dome',
      venueCity: 'Accra',
      ownerId: 'owner-demo',
      bookerId: 'booker-demo',
      bookerName: 'Efua Darko',
      bookerContact: '+233 24 771 3309',
      eventDate: getUpcomingDate(3),
      eventType: 'Corporate Summit',
      guestCount: 650,
      amount: 18500,
      currency: 'GHS' as const,
      paymentMethod: 'mtn_momo' as const,
      paymentReference: 'MM-2026-994182',
      proofImage: buildReceiptSvg(
        'MTN MOMO TRANSFER RECEIPT',
        'MM-2026-994182',
        'Aurum Grand Dome (AURUM)',
        'GHS 18,500.00',
        'Transfer Successful',
        '#22c55e',
      ),
      proofFileName: 'momo-receipt-aurum.png',
      status: 'confirmed' as const,
      createdAt: '2026-11-12T10:15:00Z',
    },
    {
      id: 'bkg-102',
      venueId: 'ven-accra-aurum',
      venueName: 'Aurum Grand Dome',
      venueCity: 'Accra',
      ownerId: 'owner-demo',
      bookerId: 'booker-demo-2',
      bookerName: 'Samuel Tetteh',
      bookerContact: 'samuel@afrotech.org',
      eventDate: getUpcomingDate(16),
      eventType: 'Conference',
      guestCount: 900,
      amount: 18500,
      currency: 'GHS' as const,
      paymentMethod: 'mtn_momo' as const,
      paymentReference: 'MM-2026-884012',
      proofImage: buildReceiptSvg(
        'MTN MOMO TRANSFER RECEIPT',
        'MM-2026-884012',
        'Aurum Grand Dome (AURUM)',
        'GHS 18,500.00',
        'Awaiting Owner Verification',
        '#f5c04a',
      ),
      proofFileName: 'afrotech-deposit-slip.png',
      status: 'payment_uploaded' as const,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'bkg-103',
      venueId: 'ven-accra-osu-pavilion',
      venueName: 'Osu Glass Pavilion',
      venueCity: 'Accra',
      ownerId: 'owner-2',
      bookerId: 'booker-demo',
      bookerName: 'Kofi Annan-Forson',
      bookerContact: '+233 20 812 4401',
      eventDate: getUpcomingDate(2),
      eventType: 'Product Launch',
      guestCount: 320,
      amount: 12000,
      currency: 'GHS' as const,
      paymentMethod: 'telecel_cash' as const,
      paymentReference: 'TC-2026-441095',
      proofImage: buildReceiptSvg(
        'TELECEL CASH MERCHANT SLIP',
        'TC-2026-441095',
        'Osu Glass Pavilion',
        'GHS 12,000.00',
        'Transfer Successful',
        '#22c55e',
      ),
      proofFileName: 'telecel-osu-launch.png',
      status: 'confirmed' as const,
      createdAt: '2026-11-16T09:40:00Z',
    },
    {
      id: 'bkg-104',
      venueId: 'ven-lagos-eko-sky',
      venueName: 'Victoria Island Skyline Terrace',
      venueCity: 'Victoria Island',
      ownerId: 'owner-4',
      bookerId: 'booker-demo-3',
      bookerName: 'Folake Adeola',
      bookerContact: 'folake@lagosfounders.ng',
      eventDate: getUpcomingDate(10),
      eventType: 'Shows',
      guestCount: 420,
      amount: 3800000,
      currency: 'NGN' as const,
      paymentMethod: 'bank_transfer' as const,
      paymentReference: 'GTB-2026-773104',
      proofImage: buildReceiptSvg(
        'GTBANK NIGERIA NIP RECEIPT',
        'GTB-2026-773104',
        'VI Skyline Terrace Ltd',
        'NGN 3,800,000.00',
        'Transfer Successful',
        '#22c55e',
      ),
      proofFileName: 'gtbank-vi-skyline-nip.png',
      status: 'confirmed' as const,
      createdAt: '2026-11-18T15:25:00Z',
    },
    {
      id: 'bkg-105',
      venueId: 'ven-london-meridian',
      venueName: 'The Meridian Conservatory',
      venueCity: 'London',
      ownerId: 'owner-5',
      bookerId: 'booker-demo-4',
      bookerName: 'Dr. Helena Wright',
      bookerContact: 'h.wright@atlanticpolicy.org.uk',
      eventDate: getUpcomingDate(6),
      eventType: 'Conferences',
      guestCount: 380,
      amount: 6400,
      currency: 'GBP' as const,
      paymentMethod: 'bank_transfer' as const,
      paymentReference: 'BAR-2026-519820',
      proofImage: buildReceiptSvg(
        'BARCLAYS UK FASTER PAYMENT',
        'BAR-2026-519820',
        'Meridian Conservatory SW7',
        'GBP 6,400.00',
        'Settled & Verified',
        '#22c55e',
      ),
      proofFileName: 'barclays-meridian-remittance.png',
      status: 'confirmed' as const,
      createdAt: '2026-11-10T11:05:00Z',
    },
  ];

  const reviews = [
    {
      id: 'rev-1',
      venueId: 'ven-accra-aurum',
      bookingId: 'bkg-101',
      bookerName: 'Efua Darko',
      rating: 5,
      comment:
        'Flawless acoustics for our 650-person FinTech summit. The dual backup generators switched instantaneously during a brief grid dip and the planning desk was attentive all week.',
      eventType: 'Corporate Summit',
      createdAt: '2026-11-15T14:20:00Z',
    },
    {
      id: 'rev-2',
      venueId: 'ven-accra-aurum',
      bookingId: 'bkg-past-1',
      bookerName: 'Nii Armah Ashitey',
      rating: 5,
      comment:
        'Hosted 950 guests for our royal evening reception. Valet flow off Ambassadorial Enclave was effortless and the 14-metre dome lighting transformed the room.',
      eventType: 'Weddings',
      createdAt: '2026-10-30T21:10:00Z',
    },
    {
      id: 'rev-3',
      venueId: 'ven-accra-osu-pavilion',
      bookingId: 'bkg-103',
      bookerName: 'Kofi Annan-Forson',
      rating: 5,
      comment:
        'The twilight glass facade and reflecting terrace made our product launch unforgettable. Guests loved the seamless indoor-outdoor flow.',
      eventType: 'Product Launch',
      createdAt: '2026-11-02T18:00:00Z',
    },
    {
      id: 'rev-4',
      venueId: 'ven-accra-osu-pavilion',
      bookingId: 'bkg-past-2',
      bookerName: 'Akosua Mensah',
      rating: 5,
      comment:
        'Climate control held steady even with 400 guests at midday, and the dedicated fiber uplink handled our global livestream without a single drop.',
      eventType: 'Conferences',
      createdAt: '2026-10-21T16:45:00Z',
    },
    {
      id: 'rev-5',
      venueId: 'ven-kumasi-royal',
      bookingId: 'bkg-past-4',
      bookerName: 'Osei-Tutu Agyeman',
      rating: 5,
      comment:
        'Warm oak acoustics gave our live orchestral showcase remarkable clarity. The outdoor marquee lawn handled VIP dining for 500 guests with ease.',
      eventType: 'Shows',
      createdAt: '2026-11-05T20:15:00Z',
    },
    {
      id: 'rev-6',
      venueId: 'ven-kumasi-royal',
      bookingId: 'bkg-past-5',
      bookerName: 'Maame Serwaa Boateng',
      rating: 4,
      comment:
        'Nana Yaw and the operations crew coordinated security, stage rigging, and broadcast booths like clockwork.',
      eventType: 'Conferences',
      createdAt: '2026-10-19T13:30:00Z',
    },
    {
      id: 'rev-7',
      venueId: 'ven-lagos-eko-sky',
      bookingId: 'bkg-104',
      bookerName: 'Folake Adeola',
      rating: 5,
      comment:
        'Unbeatable Atlantic sunset views from the Victoria Island deck. The retractable acoustic roof saved us when a coastal breeze picked up mid-show.',
      eventType: 'Shows',
      createdAt: '2026-11-19T22:00:00Z',
    },
    {
      id: 'rev-8',
      venueId: 'ven-lagos-eko-sky',
      bookingId: 'bkg-past-6',
      bookerName: 'Chidi Nwosu',
      rating: 5,
      comment:
        'VIP lounge pods and in-house sound engineer made our album listening showcase feel like a world-class production.',
      eventType: 'Parties',
      createdAt: '2026-11-01T23:15:00Z',
    },
    {
      id: 'rev-9',
      venueId: 'ven-london-meridian',
      bookingId: 'bkg-105',
      bookerName: 'Dr. Helena Wright',
      rating: 5,
      comment:
        'Seamless translation booths and breathtaking natural light in the conservatory courtyard.',
      eventType: 'Conferences',
      createdAt: '2026-10-29T12:00:00Z',
    },
    {
      id: 'rev-10',
      venueId: 'ven-london-meridian',
      bookingId: 'bkg-past-7',
      bookerName: 'Oliver Pemberton',
      rating: 5,
      comment:
        'From the Kensington limestone portico to the candlelit botanical dining hall, every detail felt timeless.',
      eventType: 'Weddings',
      createdAt: '2026-10-14T19:40:00Z',
    },
  ];

  const notifications = [
    {
      id: 'notif-1',
      targetRole: 'owner' as const,
      title: 'New payment proof uploaded',
      message: 'Samuel Tetteh uploaded MTN MoMo receipt MM-2026-884012 for Aurum Grand Dome.',
      channel: 'In-App' as const,
      read: false,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'notif-2',
      targetRole: 'admin' as const,
      title: 'Pending venue pre-checked by Bot',
      message: 'Sekondi Harbour Convention Hall passed 4/4 verification checks and awaits approval.',
      channel: 'In-App' as const,
      read: false,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'notif-3',
      targetRole: 'booker' as const,
      title: 'Booking confirmed & date locked',
      message: 'Aurum Grand Dome confirmed your payment for Corporate Summit.',
      channel: 'SMS' as const,
      read: false,
      createdAt: '2026-11-12T11:00:00Z',
    },
    {
      id: 'notif-4',
      targetRole: 'owner' as const,
      title: 'Verified 5-star review published',
      message: 'Folake Adeola left a 5.0 review for Victoria Island Skyline Terrace.',
      channel: 'Email' as const,
      read: false,
      createdAt: '2026-11-19T22:05:00Z',
    },
  ];

  const auditLogs = [
    {
      id: 'aud-1',
      actor: 'Verification Bot',
      action: 'PRE_CHECK_PASSED',
      target: 'Sekondi Harbour Convention Hall',
      detail: '4/4 integrity checks passed; recommended for admin approval.',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'aud-2',
      actor: 'Admin Console',
      action: 'LISTING_APPROVED',
      target: 'Aurum Grand Dome',
      detail: 'Approved listing in Accra, Greater Accra, Ghana.',
      createdAt: '2026-10-12T10:05:00Z',
    },
    {
      id: 'aud-3',
      actor: 'Admin Console',
      action: 'LISTING_APPROVED',
      target: 'Victoria Island Skyline Terrace',
      detail: 'Approved listing in Victoria Island, Lagos, Nigeria.',
      createdAt: '2026-10-24T11:00:00Z',
    },
  ];

  const subscriptions = [
    {
      ownerId: 'owner-demo',
      plan: 'standard_trial' as const,
      trialDaysRemaining: 14,
      status: 'trialing' as const,
      nextBillingDate: getUpcomingDate(14),
    },
  ];

  return {
    venues,
    bookings,
    reviews,
    notifications,
    auditLogs,
    subscriptions,
  };
}

function loadLocalDatabase(): VenuzaDatabase {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DB_PATH)) {
      if (process.env.VERCEL && fs.existsSync(SEED_DB_PATH)) {
        const rawSeed = fs.readFileSync(SEED_DB_PATH, 'utf-8');
        fs.writeFileSync(DB_PATH, rawSeed, 'utf-8');
        return normalizeProtectionDatabase(JSON.parse(rawSeed) as VenuzaDatabase);
      }
      const seed = normalizeProtectionDatabase(createSeedDatabase());
      fs.writeFileSync(DB_PATH, JSON.stringify(seed, null, 2), 'utf-8');
      return seed;
    }
    const raw = fs.readFileSync(DB_PATH, 'utf-8');
    return normalizeProtectionDatabase(JSON.parse(raw) as VenuzaDatabase);
  } catch {
    if (fs.existsSync(SEED_DB_PATH)) {
      return normalizeProtectionDatabase(
        JSON.parse(fs.readFileSync(SEED_DB_PATH, 'utf-8')) as VenuzaDatabase,
      );
    }
    return normalizeProtectionDatabase(createSeedDatabase());
  }
}

async function upsertWithOptionalColumns(
  supabase: SupabaseClient,
  table: string,
  rows: Array<Record<string, unknown>>,
  onConflict: string,
  optionalColumns: string[],
  operation: string,
): Promise<void> {
  if (rows.length === 0) return;
  const result = await supabase.from(table).upsert(rows, { onConflict });
  if (result.error?.code === 'PGRST204' && optionalColumns.length > 0) {
    const stripped = rows.map((row) => {
      const copy = { ...row };
      for (const col of optionalColumns) delete copy[col];
      return copy;
    });
    const retry = await supabase.from(table).upsert(stripped, { onConflict });
    assertSupabaseSuccess(operation, retry);
    return;
  }
  assertSupabaseSuccess(operation, result);
}

async function saveSupabaseDatabase(
  supabase: SupabaseClient,
  db: VenuzaDatabase,
): Promise<void> {
  const venueRows = db.venues.map((venue) => ({
    id: venue.id,
    name: venue.name,
    description: venue.description,
    country: venue.country,
    region: venue.region,
    city: venue.city,
    address: venue.address,
    latitude: venue.coordinates.lat,
    longitude: venue.coordinates.lng,
    map_x: venue.coordinates.mapX,
    map_y: venue.coordinates.mapY,
    capacity: venue.capacity,
    event_types: venue.eventTypes,
    facilities: venue.facilities,
    booking_charge: venue.bookingCharge,
    currency: venue.currency,
    planning_contact: venue.planningContact,
    visual_theme: venue.visualTheme,
    images: venue.images,
    status: venue.status,
    admin_note: venue.adminNote ?? null,
    bot_report: venue.botReport,
    rating: venue.rating,
    review_count: venue.reviewCount,
    owner_id: venue.ownerId,
    owner_user_id: venue.ownerUserId ?? null,
    owner_name: venue.ownerName,
    verification_status: venue.verificationStatus ?? 'verified_property',
    payout_account_verified: venue.payoutAccountVerified ?? true,
    account_standing: venue.accountStanding ?? 'active',
    restriction_reason: venue.restrictionReason ?? null,
    setup_buffer_hours: venue.setupBufferHours ?? 2,
    cleanup_buffer_hours: venue.cleanupBufferHours ?? 2,
    created_at: venue.createdAt,
  }));
  await upsertWithOptionalColumns(
    supabase,
    'venues',
    venueRows,
    'id',
    [
      'owner_user_id',
      'verification_status',
      'payout_account_verified',
      'account_standing',
      'restriction_reason',
      'setup_buffer_hours',
      'cleanup_buffer_hours',
    ],
    'venue save',
  );

  const validIsoDate = /^\d{4}-\d{2}-\d{2}$/;
  const bookedDateRows = db.venues.flatMap((venue) =>
    venue.bookedDates
      .filter((eventDate) => validIsoDate.test(eventDate))
      .map((eventDate) => {
        const booking = db.bookings.find(
          (candidate) =>
            candidate.venueId === venue.id &&
            candidate.eventDate === eventDate &&
            LOCKING_BOOKING_STATUSES.includes(candidate.status),
        );
        return {
          venue_id: venue.id,
          event_date: eventDate,
          source_booking_id: booking?.id ?? null,
        };
      }),
  );
  await upsertWithOptionalColumns(
    supabase,
    'venue_booked_dates',
    bookedDateRows,
    'venue_id,event_date',
    ['source_booking_id'],
    'booked-date save',
  );
  for (const venue of db.venues) {
    const cleanDates = venue.bookedDates.filter((eventDate) => validIsoDate.test(eventDate));
    const cleanupResult = cleanDates.length > 0
      ? await supabase
          .from('venue_booked_dates')
          .delete()
          .eq('venue_id', venue.id)
          .not('event_date', 'in', `(${cleanDates.join(',')})`)
      : await supabase.from('venue_booked_dates').delete().eq('venue_id', venue.id);
    assertSupabaseSuccess('booked-date cleanup', cleanupResult);
  }

  const bookingRows = db.bookings.map((booking) => ({
    id: booking.id,
    venue_id: booking.venueId,
    venue_name: booking.venueName,
    venue_city: booking.venueCity,
    owner_id: booking.ownerId,
    owner_user_id: booking.ownerUserId ?? null,
    booker_id: booking.bookerId,
    booker_user_id: booking.bookerUserId ?? null,
    booker_name: booking.bookerName,
    booker_contact: booking.bookerContact,
    event_date: booking.eventDate,
    event_start_time: booking.eventStartTime ?? '09:00',
    event_end_time: booking.eventEndTime ?? '22:00',
    setup_buffer_hours: booking.setupBufferHours ?? 2,
    cleanup_buffer_hours: booking.cleanupBufferHours ?? 2,
    event_type: booking.eventType,
    guest_count: booking.guestCount,
    amount: booking.amount,
    outstanding_balance: booking.outstandingBalance ?? 0,
    currency: booking.currency,
    payment_method: booking.paymentMethod,
    payment_reference: booking.paymentReference,
    proof_image: booking.proofImage,
    proof_file_name: booking.proofFileName,
    status: booking.status,
    agreement_id: booking.agreementId ?? null,
    agreement_accepted_at: booking.agreementAcceptedAt ?? null,
    digital_receipt: booking.receipt ?? null,
    checkin_code: booking.checkinCode ?? null,
    qr_token: booking.qrToken ?? null,
    checked_in_at: booking.checkedInAt ?? null,
    checked_in_by: booking.checkedInBy ?? null,
    booker_confirmed_completion_at: booking.bookerConfirmedCompletionAt ?? null,
    owner_confirmed_completion_at: booking.ownerConfirmedCompletionAt ?? null,
    reservation_expires_at: booking.reservationExpiresAt ?? null,
    amended_at: booking.amendedAt ?? null,
    amendment_reason: booking.amendmentReason ?? null,
    cancelled_at: booking.cancelledAt ?? null,
    cancellation_reason: booking.cancellationReason ?? null,
    dispute_reason: booking.disputeReason ?? null,
    resolution_note: booking.resolutionNote ?? null,
    created_at: booking.createdAt,
  }));
  await upsertWithOptionalColumns(
    supabase,
    'bookings',
    bookingRows,
    'id',
    [
      'owner_user_id',
      'booker_user_id',
      'event_start_time',
      'event_end_time',
      'setup_buffer_hours',
      'cleanup_buffer_hours',
      'outstanding_balance',
      'agreement_id',
      'agreement_accepted_at',
      'digital_receipt',
      'checkin_code',
      'qr_token',
      'checked_in_at',
      'checked_in_by',
      'booker_confirmed_completion_at',
      'owner_confirmed_completion_at',
      'reservation_expires_at',
      'amended_at',
      'amendment_reason',
      'cancelled_at',
      'cancellation_reason',
    ],
    'booking save',
  );

  const reviewRows = db.reviews.map((review) => ({
    id: review.id,
    venue_id: review.venueId,
    booking_id: review.bookingId,
    booker_name: review.bookerName,
    rating: Math.min(5, Math.max(1, Math.round(Number(review.rating) || 5))),
    comment: review.comment,
    event_type: review.eventType,
    created_at: review.createdAt,
  }));
  if (reviewRows.length > 0) {
    const result = await supabase
      .from('verified_reviews')
      .upsert(reviewRows, { onConflict: 'id' });
    assertSupabaseSuccess('review save', result);
  }

  const notificationRows = db.notifications.map((notification) => ({
    id: notification.id,
    target_role: notification.targetRole,
    recipient_user_id: notification.recipientUserId ?? null,
    title: notification.title,
    message: notification.message,
    channel: notification.channel,
    is_read: notification.read,
    created_at: notification.createdAt,
  }));
  await upsertWithOptionalColumns(
    supabase,
    'app_notifications',
    notificationRows,
    'id',
    ['recipient_user_id'],
    'notification save',
  );

  const auditRows = db.auditLogs.map((entry) => ({
    id: entry.id,
    actor: entry.actor,
    action: entry.action,
    target: entry.target,
    detail: entry.detail,
    created_at: entry.createdAt,
  }));
  if (auditRows.length > 0) {
    const result = await supabase.from('audit_logs').upsert(auditRows, { onConflict: 'id' });
    assertSupabaseSuccess('audit-log save', result);
  }

  const subscriptionRows = db.subscriptions.map((subscription) => ({
    owner_id: subscription.ownerId,
    plan: subscription.plan,
    trial_days_remaining: subscription.trialDaysRemaining,
    status: subscription.status,
    next_billing_date: subscription.nextBillingDate,
  }));
  if (subscriptionRows.length > 0) {
    const result = await supabase
      .from('owner_subscriptions')
      .upsert(subscriptionRows, { onConflict: 'owner_id' });
    assertSupabaseSuccess('subscription save', result);
  }

  // Persist Protection Engine state to relational tables when migrated + JSON overlay fallback
  const protectionOverlay = {
    venueOverrides: Object.fromEntries(
      db.venues.map((v) => [
        v.id,
        {
          verificationStatus: v.verificationStatus,
          payoutAccountVerified: v.payoutAccountVerified,
          accountStanding: v.accountStanding,
          restrictionReason: v.restrictionReason,
          setupBufferHours: v.setupBufferHours,
          cleanupBufferHours: v.cleanupBufferHours,
          cancellationPolicy: v.cancellationPolicy,
        },
      ]),
    ),
    bookingOverrides: Object.fromEntries(
      db.bookings.map((b) => [
        b.id,
        {
          eventStartTime: b.eventStartTime,
          eventEndTime: b.eventEndTime,
          setupBufferHours: b.setupBufferHours,
          cleanupBufferHours: b.cleanupBufferHours,
          outstandingBalance: b.outstandingBalance,
          agreementId: b.agreementId,
          agreementAcceptedAt: b.agreementAcceptedAt,
          receipt: b.receipt,
          checkinCode: b.checkinCode,
          qrToken: b.qrToken,
          checkedInAt: b.checkedInAt,
          checkedInBy: b.checkedInBy,
          bookerConfirmedCompletionAt: b.bookerConfirmedCompletionAt,
          ownerConfirmedCompletionAt: b.ownerConfirmedCompletionAt,
          reservationExpiresAt: b.reservationExpiresAt,
          amendedAt: b.amendedAt,
          amendmentReason: b.amendmentReason,
          cancelledAt: b.cancelledAt,
          cancellationReason: b.cancellationReason,
          status: b.status,
        },
      ]),
    ),
    agreements: db.agreements ?? [],
    payments: db.payments ?? [],
    paymentEvents: db.paymentEvents ?? [],
    incidents: db.incidents ?? [],
    incidentEvidence: db.incidentEvidence ?? [],
    refunds: db.refunds ?? [],
    compensationClaims: db.compensationClaims ?? [],
    ownerViolations: db.ownerViolations ?? [],
    accountRestrictions: db.accountRestrictions ?? [],
    completionConfirmations: db.completionConfirmations ?? [],
  };
  const overlayResult = await supabase.from(SUPABASE_TABLE).upsert(
    {
      id: 'protection-overlay',
      data: protectionOverlay,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' },
  );
  if (overlayResult.error && !isMissingSupabaseSchemaError(overlayResult.error)) {
    console.warn('Could not save protection overlay state:', overlayResult.error.message);
  }
}

async function loadSupabaseDatabase(supabase: SupabaseClient): Promise<VenuzaDatabase> {
  const [
    venuesResult,
    bookedDatesResult,
    bookingsResult,
    reviewsResult,
    notificationsResult,
    auditLogsResult,
    subscriptionsResult,
  ] = await Promise.all([
    supabase.from('venues').select('*').order('created_at', { ascending: false }),
    supabase.from('venue_booked_dates').select('*'),
    supabase.from('bookings').select('*').order('created_at', { ascending: false }),
    supabase.from('verified_reviews').select('*').order('created_at', { ascending: false }),
    supabase.from('app_notifications').select('*').order('created_at', { ascending: false }),
    supabase.from('audit_logs').select('*').order('created_at', { ascending: false }),
    supabase.from('owner_subscriptions').select('*'),
  ]);
  assertSupabaseSuccess('venue load', venuesResult);
  assertSupabaseSuccess('booked-date load', bookedDatesResult);
  assertSupabaseSuccess('booking load', bookingsResult);
  assertSupabaseSuccess('review load', reviewsResult);
  assertSupabaseSuccess('notification load', notificationsResult);
  assertSupabaseSuccess('audit-log load', auditLogsResult);
  assertSupabaseSuccess('subscription load', subscriptionsResult);

  const venueRows = venuesResult.data ?? [];
  const bookedDatesByVenue = new Map<string, string[]>();
  for (const row of bookedDatesResult.data ?? []) {
    const dates = bookedDatesByVenue.get(row.venue_id) ?? [];
    dates.push(String(row.event_date));
    bookedDatesByVenue.set(row.venue_id, dates);
  }

  const db: VenuzaDatabase = {
    venues: venueRows.map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      country: row.country,
      region: row.region,
      city: row.city,
      address: row.address,
      coordinates: {
        lat: Number(row.latitude),
        lng: Number(row.longitude),
        mapX: Number(row.map_x),
        mapY: Number(row.map_y),
      },
      capacity: row.capacity,
      eventTypes: row.event_types,
      facilities: row.facilities,
      bookingCharge: Number(row.booking_charge),
      currency: row.currency,
      planningContact: row.planning_contact,
      visualTheme: row.visual_theme,
      images: row.images,
      bookedDates: (bookedDatesByVenue.get(row.id) ?? []).sort(),
      status: row.status,
      ...(row.admin_note ? { adminNote: row.admin_note } : {}),
      botReport: row.bot_report,
      rating: Number(row.rating),
      reviewCount: row.review_count,
      ownerId: row.owner_id,
      ...(row.owner_user_id ? { ownerUserId: row.owner_user_id } : {}),
      ownerName: row.owner_name,
      ...(row.verification_status ? { verificationStatus: row.verification_status } : {}),
      ...(typeof row.payout_account_verified === 'boolean'
        ? { payoutAccountVerified: row.payout_account_verified }
        : {}),
      ...(row.account_standing ? { accountStanding: row.account_standing } : {}),
      ...(row.restriction_reason ? { restrictionReason: row.restriction_reason } : {}),
      ...(row.setup_buffer_hours != null ? { setupBufferHours: Number(row.setup_buffer_hours) } : {}),
      ...(row.cleanup_buffer_hours != null ? { cleanupBufferHours: Number(row.cleanup_buffer_hours) } : {}),
      ...(row.cancellation_policy ? { cancellationPolicy: row.cancellation_policy } : {}),
      createdAt: row.created_at,
    })),
    bookings: (bookingsResult.data ?? []).map((row): Booking => ({
      id: row.id,
      venueId: row.venue_id,
      venueName: row.venue_name,
      venueCity: row.venue_city,
      ownerId: row.owner_id,
      ...(row.owner_user_id ? { ownerUserId: row.owner_user_id } : {}),
      bookerId: row.booker_id,
      ...(row.booker_user_id ? { bookerUserId: row.booker_user_id } : {}),
      bookerName: row.booker_name,
      bookerContact: row.booker_contact,
      eventDate: String(row.event_date),
      ...(row.event_start_time ? { eventStartTime: String(row.event_start_time) } : {}),
      ...(row.event_end_time ? { eventEndTime: String(row.event_end_time) } : {}),
      ...(row.setup_buffer_hours != null ? { setupBufferHours: Number(row.setup_buffer_hours) } : {}),
      ...(row.cleanup_buffer_hours != null ? { cleanupBufferHours: Number(row.cleanup_buffer_hours) } : {}),
      eventType: row.event_type,
      guestCount: row.guest_count,
      amount: Number(row.amount),
      ...(row.outstanding_balance != null ? { outstandingBalance: Number(row.outstanding_balance) } : {}),
      currency: row.currency,
      paymentMethod: row.payment_method,
      paymentReference: row.payment_reference,
      proofImage: row.proof_image,
      proofFileName: row.proof_file_name,
      status: row.status,
      ...(row.agreement_id ? { agreementId: row.agreement_id } : {}),
      ...(row.agreement_accepted_at ? { agreementAcceptedAt: row.agreement_accepted_at } : {}),
      ...(row.digital_receipt ? { receipt: row.digital_receipt } : {}),
      ...(row.checkin_code ? { checkinCode: row.checkin_code } : {}),
      ...(row.qr_token ? { qrToken: row.qr_token } : {}),
      ...(row.checked_in_at ? { checkedInAt: row.checked_in_at } : {}),
      ...(row.checked_in_by ? { checkedInBy: row.checked_in_by } : {}),
      ...(row.booker_confirmed_completion_at
        ? { bookerConfirmedCompletionAt: row.booker_confirmed_completion_at }
        : {}),
      ...(row.owner_confirmed_completion_at
        ? { ownerConfirmedCompletionAt: row.owner_confirmed_completion_at }
        : {}),
      ...(row.reservation_expires_at ? { reservationExpiresAt: row.reservation_expires_at } : {}),
      ...(row.amended_at ? { amendedAt: row.amended_at } : {}),
      ...(row.amendment_reason ? { amendmentReason: row.amendment_reason } : {}),
      ...(row.cancelled_at ? { cancelledAt: row.cancelled_at } : {}),
      ...(row.cancellation_reason ? { cancellationReason: row.cancellation_reason } : {}),
      ...(row.dispute_reason ? { disputeReason: row.dispute_reason } : {}),
      ...(row.resolution_note ? { resolutionNote: row.resolution_note } : {}),
      createdAt: row.created_at,
    })),
    reviews: (reviewsResult.data ?? []).map((row): VerifiedReview => ({
      id: row.id,
      venueId: row.venue_id,
      bookingId: row.booking_id,
      bookerName: row.booker_name,
      rating: row.rating,
      comment: row.comment,
      eventType: row.event_type,
      createdAt: row.created_at,
    })),
    notifications: (notificationsResult.data ?? []).map((row): AppNotification => ({
      id: row.id,
      targetRole: row.target_role,
      ...(row.recipient_user_id ? { recipientUserId: row.recipient_user_id } : {}),
      title: row.title,
      message: row.message,
      channel: row.channel,
      read: row.is_read,
      createdAt: row.created_at,
    })),
    auditLogs: (auditLogsResult.data ?? []).map((row): AuditLogEntry => ({
      id: row.id,
      actor: row.actor,
      action: row.action,
      target: row.target,
      detail: row.detail,
      createdAt: row.created_at,
    })),
    subscriptions: (subscriptionsResult.data ?? []).map((row): OwnerSubscription => ({
      ownerId: row.owner_id,
      plan: row.plan,
      trialDaysRemaining: row.trial_days_remaining,
      status: row.status,
      nextBillingDate: String(row.next_billing_date),
    })),
  };

  const hasRelationalData = Object.values(db).some((rows) => Array.isArray(rows) && rows.length > 0);
  if (!hasRelationalData) {
    const { data: legacyState, error } = await supabase
      .from(SUPABASE_TABLE)
      .select('data')
      .eq('id', 'default')
      .maybeSingle();
    if (error && error.code !== '42P01' && error.code !== 'PGRST205') {
      throw new Error(`Supabase legacy-state load failed: ${error.message}`);
    }

    const initialData = normalizeProtectionDatabase(
      legacyState?.data ? (legacyState.data as VenuzaDatabase) : loadLocalDatabase(),
    );
    await saveSupabaseDatabase(supabase, initialData);
    return initialData;
  }

  // Merge protection overlay fields if present in venuza_app_state
  const { data: overlayRow, error: overlayError } = await supabase
    .from(SUPABASE_TABLE)
    .select('data')
    .eq('id', 'protection-overlay')
    .maybeSingle();

  if (!overlayError && overlayRow?.data && typeof overlayRow.data === 'object') {
    const overlay = overlayRow.data as Record<string, unknown>;
    const venueOverrides = (overlay.venueOverrides || {}) as Record<string, Partial<Venue>>;
    const bookingOverrides = (overlay.bookingOverrides || {}) as Record<string, Partial<Booking>>;

    db.venues = db.venues.map((v) => ({ ...v, ...(venueOverrides[v.id] || {}) }));
    db.bookings = db.bookings.map((b) => {
      const ov = bookingOverrides[b.id];
      if (!ov) return b;
      const postgresAdvanced =
        (b.status === 'confirmed' || b.status === 'refund_pending' || b.status === 'completed') &&
        (ov.status === 'payment_pending' || ov.status === 'awaiting_payment' || ov.status === 'pending');
      return {
        ...b,
        ...ov,
        status: postgresAdvanced ? b.status : (ov.status ?? b.status),
        receipt: b.receipt ?? ov.receipt,
        checkinCode: b.checkinCode ?? ov.checkinCode,
        qrToken: b.qrToken ?? ov.qrToken,
      };
    });
    db.agreements = (overlay.agreements as VenuzaDatabase['agreements']) ?? [];
    db.payments = (overlay.payments as VenuzaDatabase['payments']) ?? [];
    db.paymentEvents = (overlay.paymentEvents as VenuzaDatabase['paymentEvents']) ?? [];
    db.incidents = (overlay.incidents as VenuzaDatabase['incidents']) ?? [];
    db.incidentEvidence = (overlay.incidentEvidence as VenuzaDatabase['incidentEvidence']) ?? [];
    db.refunds = (overlay.refunds as VenuzaDatabase['refunds']) ?? [];
    db.compensationClaims = (overlay.compensationClaims as VenuzaDatabase['compensationClaims']) ?? [];
    db.ownerViolations = (overlay.ownerViolations as VenuzaDatabase['ownerViolations']) ?? [];
    db.accountRestrictions = (overlay.accountRestrictions as VenuzaDatabase['accountRestrictions']) ?? [];
    db.completionConfirmations =
      (overlay.completionConfirmations as VenuzaDatabase['completionConfirmations']) ?? [];
  }

  return normalizeProtectionDatabase(db);
}

export async function reservePaystackBooking(
  booking: {
    id: string;
    venueId: string;
    bookerId: string;
    bookerName: string;
    bookerContact: string;
    eventDate: string;
    eventStartTime?: string;
    eventEndTime?: string;
    eventType: string;
    guestCount: number;
  },
  reference: string,
): Promise<{ booking: Record<string, unknown>; amount_minor: number; currency: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase must be configured before reserving a paid booking.');
  const { data, error } = await supabase.rpc('create_paystack_booking', {
    p_booking: booking,
    p_reference: reference,
  });
  if (error) {
    const failure = new Error(`Supabase booking reservation failed: ${error.message}`);
    Object.assign(failure, { code: error.code });
    throw failure;
  }
  return data as { booking: Record<string, unknown>; amount_minor: number; currency: string };
}

export async function completePaystackBooking(input: {
  reference: string;
  success: boolean;
  providerTransactionId: string | null;
  amountMinor: number;
  currency: string;
  gatewayResponse: unknown;
}): Promise<Record<string, unknown>> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase must be configured to complete a paid booking.');
  const { data, error } = await supabase.rpc('complete_paystack_payment', {
    p_reference: input.reference,
    p_success: input.success,
    p_provider_transaction_id: input.providerTransactionId,
    p_amount_minor: input.amountMinor,
    p_currency: input.currency,
    p_gateway_response: input.gatewayResponse,
  });
  if (error) {
    const failure = new Error(`Supabase payment update failed: ${error.message}`);
    Object.assign(failure, { code: error.code });
    throw failure;
  }
  return data as Record<string, unknown>;
}

export async function uploadBookingProof(userId: string, dataUrl: string): Promise<string> {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) throw new Error('Receipt must be a JPEG, PNG, or WebP image.');

  const contentType = match[1];
  const file = Buffer.from(match[2], 'base64');
  if (file.length === 0 || file.length > 5 * 1024 * 1024) {
    throw new Error('Receipt image must be smaller than 5 MB.');
  }

  const supabase = getSupabaseClient();
  if (!supabase) return dataUrl;

  const extension = contentType === 'image/jpeg' ? 'jpg' : contentType.split('/')[1];
  const objectPath = `${userId}/${randomUUID()}.${extension}`;
  const { error } = await supabase.storage
    .from(PROOF_BUCKET)
    .upload(objectPath, file, { contentType, upsert: false });
  if (error) {
    if (/bucket|not found/i.test(error.message)) {
      return dataUrl;
    }
    throw new Error(`Receipt upload failed: ${error.message}`);
  }
  return objectPath;
}

export async function createBookingProofSignedUrl(objectPath: string): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) return objectPath;
  const { data, error } = await supabase.storage
    .from(PROOF_BUCKET)
    .createSignedUrl(objectPath, 60 * 15);
  if (error) throw new Error(`Could not create receipt access link: ${error.message}`);
  return data.signedUrl;
}

export async function deleteBookingProof(objectPath: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase.storage.from(PROOF_BUCKET).remove([objectPath]);
  if (error) throw new Error(`Could not remove receipt upload: ${error.message}`);
}

function isMissingSupabaseSchemaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const message = err instanceof Error ? err.message : String(err);
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    /schema cache|Could not find the table|relation .* does not exist/i.test(message)
  );
}

export async function loadDatabase(): Promise<VenuzaDatabase> {
  const supabase = getSupabaseClient();
  if (!supabase) return loadLocalDatabase();
  try {
    return await loadSupabaseDatabase(supabase);
  } catch (error) {
    if (isMissingSupabaseSchemaError(error)) {
      if (process.env.NODE_ENV !== 'production') {
        console.debug('Supabase tables not migrated yet; falling back to local/seed database.');
      }
      return loadLocalDatabase();
    }
    throw error;
  }
}

export async function saveDatabase(db: VenuzaDatabase): Promise<void> {
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      await saveSupabaseDatabase(supabase, db);
      return;
    } catch (error) {
      if (!isMissingSupabaseSchemaError(error)) {
        throw error;
      }
      if (process.env.NODE_ENV !== 'production') {
        console.debug('Supabase tables not migrated yet; writing to local/tmp fallback.');
      }
    }
  }

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf-8');
}

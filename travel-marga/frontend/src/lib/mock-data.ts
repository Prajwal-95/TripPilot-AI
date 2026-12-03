import type {
  Trip,
  Day,
  ItineraryResponse,
  Member,
  Expense,
  SettlementResult,
  Booking,
  WeatherForecastResponse,
  Message,
  PackingItem,
  PackingSummary,
  EmergencyDirectory,
  SafetyProfile,
  Quest,
  MarketplaceItinerary,
  TripWrappedData,
  User,
  AuthTokens,
  ActivityVoteSummary,
} from '@/types/api';
import type {
  VisaRequirement,
  PriceWatchItem,
  CreatorItinerary,
  TravelerPassport,
  SwipeActivity,
  DelayCascadeScenario,
  CabPoolGroup,
  TravelQuest,
  TaggedPhoto,
  TicketPass,
  SafetyContact,
  CarbonFootprint,
} from '@/types/features';
import type {
  GroupKitty,
  TippingRule,
  TaxRefundClaim,
  MicroWeatherHour,
  TransitComparison,
  CrowdLevel,
  JetLagPlan,
  LocalMedicine,
  AccessibilityScore,
  PostcardDesign,
  GroupPoll,
  FoodDishInfo,
} from '@/types/trip-extensions';

export const MOCK_TRIP_ID = 'trip_mumbai';

const userA = { id: 'u_ana', display_name: 'Ana', avatar_url: '' };
const userB = { id: 'u_ben', display_name: 'Ben', avatar_url: '' };
const userC = { id: 'u_ria', display_name: 'Ria', avatar_url: '' };

export const MOCK_MEMBER_USERS = { userA, userB, userC };

export const MOCK_TRIPS: Trip[] = [
  {
    id: MOCK_TRIP_ID,
    owner_id: userA.id,
    title: 'Mumbai Long Weekend',
    destination: 'Mumbai, India',
    start_date: '2026-06-10',
    end_date: '2026-06-12',
    travelers: 3,
    budget_minor: 3000000,
    currency: 'INR',
    preferences: {
      dietary: ['vegetarian'],
      budget_level: 'moderate',
      pace: 'relaxed',
      interests: ['food', 'heritage'],
      avoid: ['crowds'],
    },
    member_count: 3,
    caller_role: 'owner',
    created_at: '2026-05-01T10:00:00Z',
    updated_at: '2026-05-20T09:30:00Z',
  },
  {
    id: 'trip_kerala',
    owner_id: userB.id,
    title: 'Kerala Backwaters',
    destination: 'Alleppey, India',
    start_date: '2026-08-02',
    end_date: '2026-08-06',
    travelers: 2,
    budget_minor: 6000000,
    currency: 'INR',
    member_count: 2,
    caller_role: 'editor',
    created_at: '2026-05-10T08:00:00Z',
    updated_at: '2026-05-15T11:00:00Z',
  },
  {
    id: 'trip_kyoto',
    owner_id: userC.id,
    title: 'Kyoto in Bloom',
    destination: 'Kyoto, Japan',
    start_date: '2025-04-01',
    end_date: '2025-04-05',
    travelers: 4,
    budget_minor: 4000000,
    currency: 'JPY',
    member_count: 4,
    caller_role: 'viewer',
    created_at: '2025-02-01T08:00:00Z',
    updated_at: '2025-02-20T11:00:00Z',
  },
];

export const MOCK_TRIP = MOCK_TRIPS[0];

const day1: Day = {
  id: 'day_1',
  itinerary_version_id: 'v1',
  date: '2026-06-10',
  day_index: 1,
  theme: 'Arrival & the Marina',
  activities: [
    {
      id: 'act_1',
      day_id: 'day_1',
      position: 1,
      name: 'Check-in — The Grand Residency',
      category: 'stay',
      start_time: '14:00',
      duration_min: 45,
      estimated_cost_minor: 0,
      location_name: 'MG Road, Bandra West',
      lat: 18.9705,
      lng: 72.8275,
      notes: 'Early check-in arranged.',
      score: 4,
      user_vote: 1,
    },
    {
      id: 'act_2',
      day_id: 'day_1',
      position: 2,
      name: 'Bandra-Worli Sea Link drive at dusk',
      category: 'transport',
      start_time: '17:30',
      duration_min: 40,
      estimated_cost_minor: 9000,
      location_name: 'Bandra-Worli Sea Link',
      lat: 19.042,
      lng: 72.843,
      score: 7,
      user_vote: 1,
    },
    {
      id: 'act_3',
      day_id: 'day_1',
      position: 3,
      name: 'Dinner at Bombay Bar & Kitchen',
      category: 'food',
      start_time: '20:00',
      duration_min: 120,
      estimated_cost_minor: 35000,
      location_name: 'Juhu, Bandra West',
      lat: 19.0903,
      lng: 72.8349,
      score: 3,
      user_vote: 0,
    },
  ],
};

const day2: Day = {
  id: 'day_2',
  itinerary_version_id: 'v1',
  date: '2026-06-11',
  day_index: 2,
  theme: 'Heritage & the Gateway',
  activities: [
    {
      id: 'act_4',
      day_id: 'day_2',
      position: 1,
      name: 'Gateway of India & Colaba Causeway walk',
      category: 'sightseeing',
      start_time: '09:00',
      duration_min: 120,
      estimated_cost_minor: 500,
      location_name: 'Gateway of India, Colaba',
      lat: 18.922,
      lng: 72.8337,
      score: 6,
      user_vote: 1,
    },
    {
      id: 'act_5',
      day_id: 'day_2',
      position: 2,
      name: 'Elephanta Caves cruise',
      category: 'nature',
      start_time: '11:30',
      duration_min: 240,
      estimated_cost_minor: 8500,
      location_name: 'Elephanta Island',
      lat: 18.963,
      lng: 72.931,
      notes: 'Outdoor — weather sensitive.',
      score: 2,
      user_vote: -1,
    },
    {
      id: 'act_6',
      day_id: 'day_2',
      position: 3,
      name: 'Chhatrapati Shivaji Museum',
      category: 'culture',
      start_time: '16:00',
      duration_min: 90,
      estimated_cost_minor: 400,
      location_name: 'Colaba, Mumbai',
      lat: 18.9228,
      lng: 72.833,
      score: 5,
      user_vote: 0,
    },
  ],
};

const day3: Day = {
  id: 'day_3',
  itinerary_version_id: 'v1',
  date: '2026-06-12',
  day_index: 3,
  theme: 'Marine Drive & Departure',
  activities: [
    {
      id: 'act_7',
      day_id: 'day_3',
      position: 1,
      name: 'Marine Drive sunrise stroll',
      category: 'nature',
      start_time: '06:00',
      duration_min: 60,
      estimated_cost_minor: 0,
      location_name: 'Marine Drive',
      lat: 18.9405,
      lng: 72.8235,
      score: 8,
      user_vote: 1,
    },
    {
      id: 'act_8',
      day_id: 'day_3',
      position: 2,
      name: 'Check-out & airport transfer',
      category: 'transport',
      start_time: '12:00',
      duration_min: 90,
      estimated_cost_minor: 15000,
      location_name: 'Chhatrapati Shivaji Intl Airport',
      lat: 19.0896,
      lng: 72.8656,
      score: 0,
      user_vote: 0,
    },
  ],
};

export const MOCK_MEMBERS: Member[] = [
  { id: 'm1', trip_id: MOCK_TRIP_ID, user_id: 'u_ana', role: 'owner', created_at: '2026-05-01T10:00:00Z', user: { id: 'u_ana', email: 'ana@t.com', display_name: 'Ana' } },
  { id: 'm2', trip_id: MOCK_TRIP_ID, user_id: 'u_ben', role: 'editor', created_at: '2026-05-02T10:00:00Z', user: { id: 'u_ben', email: 'ben@t.com', display_name: 'Ben' } },
  { id: 'm3', trip_id: MOCK_TRIP_ID, user_id: 'u_ria', role: 'viewer', created_at: '2026-05-03T10:00:00Z', user: { id: 'u_ria', email: 'ria@t.com', display_name: 'Ria' } },
];

export const MOCK_EXPENSES: Expense[] = [
  {
    id: 'e1',
    trip_id: MOCK_TRIP_ID,
    paid_by_user_id: 'u_ana',
    description: 'Hotel — 3 nights',
    amount_minor: 900000,
    currency: 'INR',
    category: 'stay',
    spent_on: '2026-06-10',
    created_at: '2026-06-09T10:00:00Z',
    updated_at: '2026-06-09T10:00:00Z',
    splits: [
      { user_id: 'u_ana', share_minor: 300000 },
      { user_id: 'u_ben', share_minor: 300000 },
      { user_id: 'u_ria', share_minor: 300000 },
    ],
  },
  {
    id: 'e2',
    trip_id: MOCK_TRIP_ID,
    paid_by_user_id: 'u_ben',
    description: 'Sea Link & local taxis',
    amount_minor: 45000,
    currency: 'INR',
    category: 'transport',
    spent_on: '2026-06-11',
    created_at: '2026-06-11T19:00:00Z',
    updated_at: '2026-06-11T19:00:00Z',
    splits: [
      { user_id: 'u_ana', share_minor: 15000 },
      { user_id: 'u_ben', share_minor: 15000 },
      { user_id: 'u_ria', share_minor: 15000 },
    ],
  },
  {
    id: 'e3',
    trip_id: MOCK_TRIP_ID,
    paid_by_user_id: 'u_ria',
    description: 'Dinner at Bombay Bar',
    amount_minor: 35000,
    currency: 'INR',
    category: 'food',
    spent_on: '2026-06-10',
    created_at: '2026-06-10T22:00:00Z',
    updated_at: '2026-06-10T22:00:00Z',
    splits: [
      { user_id: 'u_ana', share_minor: 11667 },
      { user_id: 'u_ben', share_minor: 11667 },
      { user_id: 'u_ria', share_minor: 11666 },
    ],
  },
];

export const MOCK_SETTLEMENT: SettlementResult = {
  trip_id: MOCK_TRIP_ID,
  net_balances: { u_ana: 150000, u_ben: 380000, u_ria: -530000 },
  transfers: [
    { from_user_id: 'u_ria', to_user_id: 'u_ben', amount_minor: 380000, creditor_upi_id: 'ben@okaxis', creditor_name: 'Ben', upi_uri: 'upi://pay?pa=ben@okaxis&pn=Ben&am=3800.00&cu=INR' },
    { from_user_id: 'u_ria', to_user_id: 'u_ana', amount_minor: 150000, creditor_upi_id: 'ana@okhdfc', creditor_name: 'Ana', upi_uri: 'upi://pay?pa=ana@okhdfc&pn=Ana&am=1500.00&cu=INR' },
  ],
  settled_at: '2026-06-12T18:00:00Z',
};

export const MOCK_BOOKINGS: Booking[] = [
  {
    id: 'b1',
    trip_id: MOCK_TRIP_ID,
    created_by: 'u_ana',
    booking_type: 'flight',
    provider_name: 'IndiGo',
    confirmation_code: '6AB3KQ',
    status: 'confirmed',
    title: 'DEL → BOM Flight 6E-1421',
    start_time: '2026-06-10T09:15:00Z',
    end_time: '2026-06-10T12:00:00Z',
    location_start: 'Delhi (DEL)',
    location_end: 'Mumbai (BOM)',
    cost: 7800,
    currency: 'INR',
    details: { seat: '12A' },
    created_at: '2026-05-05T10:00:00Z',
    updated_at: '2026-05-05T10:00:00Z',
  },
  {
    id: 'b2',
    trip_id: MOCK_TRIP_ID,
    created_by: 'u_ben',
    booking_type: 'lodging',
    provider_name: 'The Grand Residency',
    confirmation_code: 'GR-88213',
    status: 'confirmed',
    title: 'Deluxe Room, 3 nights',
    start_time: '2026-06-10T14:00:00Z',
    end_time: '2026-06-12T12:00:00Z',
    location_start: 'MG Road, Bandra West',
    cost: 270000,
    currency: 'INR',
    created_at: '2026-05-06T10:00:00Z',
    updated_at: '2026-05-06T10:00:00Z',
  },
];

export const MOCK_WEATHER: WeatherForecastResponse = {
  trip_id: MOCK_TRIP_ID,
  forecasts: [
    { date: '2026-06-10', temp_max: 31, temp_min: 24, precipitation_probability: 10, condition: 'Clear', is_outdoor_friendly: true },
    { date: '2026-06-11', temp_max: 29, temp_min: 24, precipitation_probability: 75, condition: 'Heavy rain', is_outdoor_friendly: false },
    { date: '2026-06-12', temp_max: 30, temp_min: 25, precipitation_probability: 30, condition: 'Partly cloudy', is_outdoor_friendly: true },
  ],
  conflicts: [
    {
      activity_id: 'act_5',
      activity_title: 'Elephanta Caves cruise',
      day_id: 'day_2',
      date: '2026-06-11',
      condition: 'Heavy rain',
      precipitation_probability: 75,
      suggested_action: 'move_indoor_or_reschedule',
    },
  ],
  total_conflicts: 1,
};

export const MOCK_MESSAGES: Message[] = [
  { id: 'msg1', trip_id: MOCK_TRIP_ID, user_id: 'u_ana', body: 'Everyone booked for the Sea Link drive at dusk?', created_at: '2026-06-08T10:00:00Z', updated_at: '2026-06-08T10:00:00Z', user: { display_name: 'Ana' }, reply_count: 2 },
  { id: 'msg2', trip_id: MOCK_TRIP_ID, user_id: 'u_ben', body: 'Yes! I already split the taxi with Ria.', created_at: '2026-06-08T10:04:00Z', updated_at: '2026-06-08T10:04:00Z', user: { display_name: 'Ben' }, parent_id: 'msg1' },
  { id: 'msg3', trip_id: MOCK_TRIP_ID, user_id: 'u_ria', body: 'Heads up — weather looks rough on the 11th. Should we move the caves cruise?', created_at: '2026-06-08T11:20:00Z', updated_at: '2026-06-08T11:20:00Z', user: { display_name: 'Ria' } },
];

export const MOCK_PACKING_ITEMS: PackingItem[] = [
  { id: 'p1', trip_id: MOCK_TRIP_ID, name: 'Passports', category: 'documents', quantity: 3, is_packed: true, packed_by: 'u_ana', created_by: 'u_ana', created_at: '2026-06-01T10:00:00Z', updated_at: '2026-06-01T10:00:00Z' },
  { id: 'p2', trip_id: MOCK_TRIP_ID, name: 'Light rain jacket', category: 'clothing', quantity: 3, is_packed: false, created_by: 'u_ria', created_at: '2026-06-01T10:05:00Z', updated_at: '2026-06-01T10:05:00Z' },
  { id: 'p3', trip_id: MOCK_TRIP_ID, name: 'Comfortable walking shoes', category: 'clothing', quantity: 3, is_packed: true, packed_by: 'u_ben', created_by: 'u_ben', created_at: '2026-06-01T10:10:00Z', updated_at: '2026-06-01T10:10:00Z' },
  { id: 'p4', trip_id: MOCK_TRIP_ID, name: 'Refillable water bottle', category: 'essentials', quantity: 3, is_packed: false, created_by: 'u_ana', created_at: '2026-06-01T10:15:00Z', updated_at: '2026-06-01T10:15:00Z' },
];

export const MOCK_PACKING_SUMMARY: PackingSummary = {
  trip_id: MOCK_TRIP_ID,
  total_items: 4,
  packed_items: 2,
  completion_pct: 50,
  by_category: { documents: { total: 1, packed: 1 }, clothing: { total: 2, packed: 1 }, essentials: { total: 1, packed: 0 } },
};

export const MOCK_EMERGENCY_DIRECTORY: EmergencyDirectory = {
  id: 'ed1',
  trip_id: MOCK_TRIP_ID,
  country_code: 'IN',
  police_number: '100',
  ambulance_number: '108',
  fire_number: '101',
  general_emergency: '112',
  nearest_hospital_name: 'Lilavati Hospital',
  nearest_hospital_address: 'Bandra Kurla Complex, Mumbai',
  nearest_hospital_phone: '+91-22-2666-1000',
  embassy_info: [{ name: 'Embassy of the United States', phone: '+91-11-3393-1000' }],
  notes: 'Keep an eye out for heavy traffic on the Sea Link during rain.',
};

export const MOCK_SAFETY_PROFILE: SafetyProfile = {
  id: 'sp1',
  trip_id: MOCK_TRIP_ID,
  user_id: 'u_ana',
  display_name: 'Ana',
  blood_type: 'B+',
  allergies: 'Peanuts',
  medications: 'Loratadine',
  medical_conditions: null,
  emergency_contact_name: 'Dev Sharma',
  emergency_contact_relationship: 'Brother',
  emergency_contact_phone: '+91-98100-12345',
  insurance_provider: 'HDFC Ergo',
  insurance_policy_number: 'TR-20931',
  insurance_contact_phone: '+91-22-4004-0000',
  is_shared_with_group: true,
};

export const MOCK_GROUP_CARDS: SafetyProfile[] = [
  MOCK_SAFETY_PROFILE,
  { id: 'sp2', trip_id: MOCK_TRIP_ID, user_id: 'u_ben', display_name: 'Ben', blood_type: 'O+', allergies: null, medications: null, medical_conditions: 'Mild asthma', emergency_contact_name: 'Meera Rao', emergency_contact_relationship: 'Spouse', emergency_contact_phone: '+91-98100-55555', insurance_provider: 'ICICI Lombard', insurance_policy_number: 'TR-11233', insurance_contact_phone: null, is_shared_with_group: true },
  { id: 'sp3', trip_id: MOCK_TRIP_ID, user_id: 'u_ria', display_name: 'Ria', blood_type: 'A+', allergies: 'Dairy', medications: null, medical_conditions: null, emergency_contact_name: 'Kunal Rao', emergency_contact_relationship: 'Father', emergency_contact_phone: '+91-98100-77777', insurance_provider: null, insurance_policy_number: null, insurance_contact_phone: null, is_shared_with_group: true },
];

export const MOCK_QUESTS: Quest[] = [
  { id: 'q1', trip_id: MOCK_TRIP_ID, title: 'Find the best vada pav', description: 'Snap a photo of your vada pav spot and tag the group.', points: 50, completed_by: 'u_ben', completed_at: '2026-06-10T13:20:00Z' },
  { id: 'q2', trip_id: MOCK_TRIP_ID, title: 'Sunset on Marine Drive', description: 'Be the first to post a sunset shot from the promenade.', points: 30, completed_by: null },
  { id: 'q3', trip_id: MOCK_TRIP_ID, title: 'Street food challenge', description: 'Try 3 different street snacks in one day.', points: 80, completed_by: null },
];

export const MOCK_MARKETPLACE: MarketplaceItinerary[] = [
  { id: 'mp1', title: '7-Day Kerala Slow Travel', destination: 'Kerala, India', owner_id: 'u_pub1', fork_count: 128, tags: ['backwaters', 'spice', 'slow'], start_date: '2026-08-01', end_date: '2026-08-07' },
  { id: 'mp2', title: 'Tokyo Neon Weekend', destination: 'Tokyo, Japan', owner_id: 'u_pub2', fork_count: 342, tags: ['food', 'nightlife', 'urban'], start_date: '2026-03-14', end_date: '2026-03-16' },
  { id: 'mp3', title: 'Himalayan Trek: Valley of Flowers', destination: 'Uttarakhand, India', owner_id: 'u_pub3', fork_count: 89, tags: ['trek', 'nature'], start_date: '2026-07-10', end_date: '2026-07-16' },
];

export const MOCK_WRAPPED: TripWrappedData = {
  trip_id: MOCK_TRIP_ID,
  title: 'Mumbai Long Weekend',
  destination: 'Mumbai, India',
  total_days: 3,
  total_activities: 8,
  total_spent_minor: 980000,
  currency: 'INR',
  top_category: 'stay',
  memorable_moments: ['The Sea Link glow at 5:30 PM', 'That last-minute vada pav detour', 'Sunrise on Marine Drive'],
  traveler_vibe: 'The Foodie Explorers',
  travelogue_summary:
    'Three days, eight adventures, and exactly one very rainy afternoon that turned out to be the best. You balanced heritage walks with late dinners, and kept the budget in check.',
};


export const MOCK_DAYS: Day[] = [day1, day2, day3];

export const MOCK_ITINERARY: ItineraryResponse = {
  current_version: {
    id: 'v1',
    trip_id: MOCK_TRIP_ID,
    version_number: 3,
    source: 'ai_generated',
    is_current: true,
    generation_meta: { model: 'travel-marga-ai', prompt: 'relaxed food-heavy Mumbai trip' },
    created_at: '2026-05-18T12:00:00Z',
    days: MOCK_DAYS,
  },
  versions: [
    { id: 'v1', trip_id: MOCK_TRIP_ID, version_number: 3, source: 'ai_generated', is_current: true, created_at: '2026-05-18T12:00:00Z', days: MOCK_DAYS },
    { id: 'v0', trip_id: MOCK_TRIP_ID, version_number: 2, source: 'manual', is_current: false, created_at: '2026-05-10T12:00:00Z', days: [] },
  ],
};


// ============================================================================
// FEATURE 1: Visa & Entry Requirement Radar
// ============================================================================

export const MOCK_VISA_REQUIREMENTS: VisaRequirement[] = [
  {
    passportCountry: 'India',
    destinationCountry: 'Thailand',
    visaType: 'visa-free',
    maxDays: 60,
    validityRule: 'Passport must have at least 6 months remaining validity from entry date and 2 blank pages.',
    officialPortalUrl: 'https://www.immigration.go.th/',
    mandatoryChecklist: [
      'Return air ticket',
      'Hotel reservation proof',
      'Minimum cash requirement (THB 20,000 per person / THB 40,000 per family)',
      'Customs health declaration',
    ],
  },
  {
    passportCountry: 'India',
    destinationCountry: 'Japan',
    visaType: 'evisa',
    maxDays: 90,
    validityRule: 'Passport valid for the entire stay; eVisa must be obtained before departure.',
    officialPortalUrl: 'https://www.evisa.mofa.go.jp/',
    mandatoryChecklist: [
      'Return air ticket',
      'Hotel reservation proof',
      'Bank statement (last 3 months)',
      'Visa application form with photo',
    ],
  },
  {
    passportCountry: 'India',
    destinationCountry: 'France',
    visaType: 'embassy',
    maxDays: 90,
    validityRule: 'Schengen visa required; passport valid 3 months beyond return date.',
    officialPortalUrl: 'https://france-visas.gouv.fr/',
    mandatoryChecklist: [
      'Schengen visa appointment',
      'Travel insurance (€30,000 coverage)',
      'Flight itinerary',
      'Proof of accommodation',
    ],
  },
  {
    passportCountry: 'India',
    destinationCountry: 'Vietnam',
    visaType: 'evisa',
    maxDays: 30,
    validityRule: 'Single-entry eVisa; passport valid 6 months beyond entry.',
    officialPortalUrl: 'https://www.vietnamimmigration.com/',
    mandatoryChecklist: [
      'eVisa approval letter',
      'Return air ticket',
      'Hotel booking',
      'Two passport photos',
    ],
  },
  {
    passportCountry: 'India',
    destinationCountry: 'USA',
    visaType: 'embassy',
    maxDays: 180,
    validityRule: 'B1/B2 visa required; visa interview at embassy/consulate.',
    officialPortalUrl: 'https://travel.state.gov/',
    mandatoryChecklist: [
      'DS-160 confirmation',
      'Visa interview appointment',
      'SEVIS fee receipt (if student)',
      'Financial proof',
    ],
  },
];

// ============================================================================
// FEATURE 2: Fare Price Drop Watcher
// ============================================================================

export const MOCK_PRICE_WATCH: PriceWatchItem[] = [
  {
    id: 'pw1',
    origin: 'Delhi (DEL)',
    destination: 'Bangkok (BKK)',
    targetPrice: 18000,
    currentPrice: 21500,
    history: [
      { date: '2026-05-28', price: 24000 },
      { date: '2026-06-02', price: 23500 },
      { date: '2026-06-06', price: 22000 },
      { date: '2026-06-09', price: 21500 },
    ],
    trend: 'drop',
    recommendation: 'Prices dipped 10% in 3 days. Book now before weekend spike.',
  },
  {
    id: 'pw2',
    origin: 'Mumbai (BOM)',
    destination: 'Dubai (DXB)',
    targetPrice: 15000,
    currentPrice: 17200,
    history: [
      { date: '2026-05-28', price: 15500 },
      { date: '2026-06-02', price: 16800 },
      { date: '2026-06-06', price: 17500 },
      { date: '2026-06-09', price: 17200 },
    ],
    trend: 'rise',
    recommendation: 'Prices rising steadily. Expected to spike in 5 days — book immediately.',
  },
  {
    id: 'pw3',
    origin: 'Bangalore (BLR)',
    destination: 'Goa (GOI)',
    targetPrice: 4500,
    currentPrice: 4200,
    history: [
      { date: '2026-05-28', price: 5200 },
      { date: '2026-06-02', price: 4800 },
      { date: '2026-06-06', price: 4300 },
      { date: '2026-06-09', price: 4200 },
    ],
    trend: 'stable',
    recommendation: 'Near target price. Good time to book within 48 hours.',
  },
];

// ============================================================================
// FEATURE 3: Creator Marketplace & Forking
// ============================================================================

export const MOCK_CREATOR_ITINERARIES: CreatorItinerary[] = [
  {
    id: 'ci1',
    title: '7 Days in Hidden Meghalaya',
    author: { name: 'Priya Sharma', avatar: '/avatars/priya.jpg', handle: '@wanderlust_priya' },
    destination: 'Shillong, India',
    days: 7,
    likes: 1280,
    forks: 342,
    coverImage: 'https://images.unsplash.com/photo-1586726782757-4a5688584221?q=80&w=800&auto=format&fit=crop',
    summary: 'Off-the-beaten-path Meghalaya: living root bridges, crystal clear rivers, and misty hills.',
    highlights: ['Living Root Bridges', 'Dawki River', 'Mawlynnong Village', 'Cherrapunji Falls'],
  },
  {
    id: 'ci2',
    title: 'Kyoto on a Shoestring Budget',
    author: { name: 'Kenji Tanaka', avatar: '/avatars/kenji.jpg', handle: '@budget_japan' },
    destination: 'Kyoto, Japan',
    days: 5,
    likes: 2150,
    forks: 680,
    coverImage: 'https://images.unsplash.com/photo-1493976040374-85c8870366a9?q=80&w=800&auto=format&fit=crop',
    summary: 'Experience Kyoto\'s temples and gardens without breaking the bank.',
    highlights: ['Fushimi Inari', 'Arashiyama Bamboo', 'Kinkaku-ji', 'Nishiki Market'],
  },
  {
    id: 'ci3',
    title: 'Paris Art & Café Circuit',
    author: { name: 'Marie Dubois', avatar: '/avatars/marie.jpg', handle: '@paris_local' },
    destination: 'Paris, France',
    days: 4,
    likes: 980,
    forks: 156,
    coverImage: 'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?q=80&w=800&auto=format&fit=crop',
    summary: 'Louvre, Montmartre, and hidden café corners — Paris for art lovers.',
    highlights: ['Louvre Museum', 'Montmartre', 'Seine Cruise', 'Latin Quarter'],
  },
  {
    id: 'ci4',
    title: 'Thailand Islands Hopping',
    author: { name: 'Arun Mehta', avatar: '/avatars/arun.jpg', handle: '@island_hopper' },
    destination: 'Phuket, Thailand',
    days: 10,
    likes: 1890,
    forks: 410,
    coverImage: 'https://images.unsplash.com/photo-1476754763213-8293e2c08c8d?q=80&w=800&auto=format&fit=crop',
    summary: 'Phi Phi, Krabi, and Koh Lanta — island paradise on a budget.',
    highlights: ['Maya Bay', 'Railay Beach', 'Koh Lanta', 'Phi Phi Viewpoint'],
  },
];

// ============================================================================
// FEATURE 4: Digital Passport & Gear Locker
// ============================================================================

export const MOCK_TRAVELER_PASSPORT: TravelerPassport = {
  userId: 'u_ana',
  countriesVisited: 12,
  badges: [
    { id: 'b1', name: 'Monsoon Nomad', icon: '🌧️', description: 'Traveled during monsoon season in 3 countries.' },
    { id: 'b2', name: 'High Altitude Trekker', icon: '🏔️', description: 'Reached 3,000m+ elevation on a trek.' },
    { id: 'b3', name: 'Foodie Trailblazer', icon: '🍜', description: 'Tried 50+ local dishes across 10 cities.' },
    { id: 'b4', name: 'Solo Explorer', icon: '🧭', description: 'Completed a solo trip of 7+ days.' },
  ],
  gearLocker: [
    { id: 'g1', name: 'Osprey Farpoint 40', weightKg: 1.8, category: 'Electronics' },
    { id: 'g2', name: 'MacBook Air M2', weightKg: 1.2, category: 'Electronics' },
    { id: 'g3', name: 'Patagonia Nano Puff', weightKg: 0.3, category: 'Apparel' },
    { id: 'g4', name: 'Merino Wool Socks (3 pairs)', weightKg: 0.15, category: 'Apparel' },
    { id: 'g5', name: 'First Aid Kit', weightKg: 0.4, category: 'Medical' },
    { id: 'g6', name: 'Water Purifier Bottle', weightKg: 0.45, category: 'Essentials' },
  ],
};

// ============================================================================
// FEATURE 6: Tinder-Style Activity Swipe Matcher
// ============================================================================

export const MOCK_SWIPE_ACTIVITIES: SwipeActivity[] = [
  {
    id: 'sa1',
    title: 'Street Food Tour — Chowpatty',
    category: 'food',
    image: 'https://images.unsplash.com/photo-1565299624946-b28f43a0ae38?q=80&w=400&auto=format&fit=crop',
    rating: 4.7,
    priceRange: '₹300-600',
    duration: '2 hours',
    votes: [
      { userId: 'u_ana', vote: 'yes' },
      { userId: 'u_ben', vote: 'yes' },
    ],
  },
  {
    id: 'sa2',
    title: 'Sunset Cruise — Marine Drive',
    category: 'nature',
    image: 'https://images.unsplash.com/photo-1549161898-000085568462?q=80&w=400&auto=format&fit=crop',
    rating: 4.5,
    priceRange: '₹800-1200',
    duration: '1.5 hours',
    votes: [
      { userId: 'u_ana', vote: 'yes' },
      { userId: 'u_ben', vote: 'no' },
    ],
  },
  {
    id: 'sa3',
    title: 'Heritage Walk — Fort Area',
    category: 'culture',
    image: 'https://images.unsplash.com/photo-1530452297083-fa0948d2233a?q=80&w=400&auto=format&fit=crop',
    rating: 4.2,
    priceRange: 'Free',
    duration: '3 hours',
    votes: [
      { userId: 'u_ana', vote: 'yes' },
      { userId: 'u_ben', vote: 'yes' },
      { userId: 'u_ria', vote: 'yes' },
    ],
  },
  {
    id: 'sa4',
    title: 'Bollywood Dance Class',
    category: 'entertainment',
    image: 'https://images.unsplash.com/photo-1534428834138-6bf72e5985f3?q=80&w=400&auto=format&fit=crop',
    rating: 4.6,
    priceRange: '₹1500-2000',
    duration: '1 hour',
    votes: [],
  },
];

// ============================================================================
// FEATURE 7: Delay Cascade Schedule Rebalancer
// ============================================================================

export const MOCK_DELAY_CASCADE: DelayCascadeScenario = {
  originalArrival: '2026-06-11T14:30:00Z',
  newArrival: '2026-06-11T17:30:00Z',
  affectedDay: 2,
  conflicts: [
    { time: '15:00', activity: 'Elephanta Caves cruise', status: 'missed' },
    { time: '16:00', activity: 'Chhatrapati Shivaji Museum', status: 'delayed' },
    { time: '20:00', activity: 'Dinner at Bombay Bar', status: 'ok' },
  ],
  suggestedPlan: [
    { time: '18:00', activity: 'Direct hotel check-in', note: 'Skip museum; head straight to hotel after arrival.' },
    { time: '19:30', activity: 'Dinner at Bombay Bar', note: 'Keep original reservation — delay works in your favor.' },
    { time: '21:00', activity: 'Marine Drive stroll', note: 'Light evening walk instead of missed cruise.' },
  ],
};

// ============================================================================
// FEATURE 9: Group Cab Pooling
// ============================================================================

export const MOCK_CAB_POOLS: CabPoolGroup[] = [
  {
    id: 'cp1',
    vehicleName: 'Cab A — Uber XL',
    capacity: 6,
    assignedMembers: ['u_ana', 'u_ben'],
    fare: 850,
    notes: 'Airport to hotel — morning arrival.',
  },
  {
    id: 'cp2',
    vehicleName: 'Cab B — Ola Sedan',
    capacity: 4,
    assignedMembers: ['u_ria'],
    fare: 620,
    notes: 'Airport to hotel — separate flight.',
  },
];

// ============================================================================
// FEATURE 10: Travel Quests & Photo Scavenger Hunt
// ============================================================================

export const MOCK_TRAVEL_QUESTS: TravelQuest[] = [
  { id: 'tq1', title: 'Find the best vada pav', description: 'Snap a photo of your vada pav spot and tag the group.', points: 50, completed: true, completedBy: 'u_ben', photoUrl: '/quests/vada-pav.jpg' },
  { id: 'tq2', title: 'Sunset on Marine Drive', description: 'Be the first to post a sunset shot from the promenade.', points: 30, completed: false },
  { id: 'tq3', title: 'Street food challenge', description: 'Try 3 different street snacks in one day.', points: 80, completed: false },
  { id: 'tq4', title: 'Heritage selfie at Gateway', description: 'Take a selfie with Gateway of India in background.', points: 40, completed: false },
  { id: 'tq5', title: 'Record local street music', description: 'Capture 30 seconds of street performer audio.', points: 60, completed: false },
];

// ============================================================================
// FEATURE 11: Activity-Sorted Group Photo Cloud
// ============================================================================

export const MOCK_TAGGED_PHOTOS: TaggedPhoto[] = [
  {
    id: 'tp1',
    url: 'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?q=80&w=600&auto=format&fit=crop',
    caption: 'Sea Link at dusk',
    uploadedBy: 'u_ana',
    timestamp: '2026-06-10T18:45:00Z',
    linkedActivityId: 'act_2',
    likes: 12,
  },
  {
    id: 'tp2',
    url: 'https://images.unsplash.com/photo-1518690028697-64cb68943658?q=80&w=600&auto=format&fit=crop',
    caption: 'Gateway of India morning',
    uploadedBy: 'u_ben',
    timestamp: '2026-06-11T09:30:00Z',
    linkedActivityId: 'act_4',
    likes: 8,
  },
  {
    id: 'tp3',
    url: 'https://images.unsplash.com/photo-1544967656-172b98e48c3d?q=80&w=600&auto=format&fit=crop',
    caption: 'Vada pav close-up',
    uploadedBy: 'u_ria',
    timestamp: '2026-06-10T13:20:00Z',
    linkedActivityId: 'act_3',
    likes: 15,
  },
];

// ============================================================================
// FEATURE 15: Ticket & QR Vault
// ============================================================================

export const MOCK_TICKET_PASSES: TicketPass[] = [
  {
    id: 'tk1',
    type: 'flight',
    title: 'DEL → BOM Flight 6E-1421',
    confirmationCode: '6AB3KQ',
    qrData: 'TRAVELMARGA:6AB3KQ:DEL:BOM:2026-06-10T09:15Z',
    gateOrPlatform: 'G12',
    seat: '12A',
    dateTime: '2026-06-10T09:15:00Z',
  },
  {
    id: 'tk2',
    type: 'hotel',
    title: 'The Grand Residency — Deluxe Room',
    confirmationCode: 'GR-88213',
    qrData: 'TRAVELMARGA:GR88213:HOTEL:BOM:2026-06-10',
    gateOrPlatform: 'Front Desk',
    seat: 'Room 405',
    dateTime: '2026-06-10T14:00:00Z',
  },
  {
    id: 'tk3',
    type: 'attraction',
    title: 'Elephanta Caves — Entry Ticket',
    confirmationCode: 'EC-5521',
    qrData: 'TRAVELMARGA:EC5521:ATTRACTION:BOM:2026-06-11',
    gateOrPlatform: 'Gate A',
    seat: '',
    dateTime: '2026-06-11T11:30:00Z',
  },
];

// ============================================================================
// FEATURE 14: Safety Contact
// ============================================================================

export const MOCK_SAFETY_CONTACT: SafetyContact = {
  emergencyNumber: '112',
  nearestHospital: 'Lilavati Hospital',
  hospitalPhone: '+91-22-2666-1000',
  embassyAddress: 'Shantipath, Chanakyapuri, New Delhi 110021',
  embassyPhone: '+91-11-3393-1000',
  localPolicePhone: '100',
};

// ============================================================================
// FEATURE 16: Carbon Footprint
// ============================================================================

export const MOCK_CARBON_FOOTPRINT: CarbonFootprint = {
  totalKgCO2: 420,
  flightKgCO2: 320,
  groundKgCO2: 100,
  savingsVsCarKgCO2: 180,
  offsetTreesCount: 7,
};

// ============================================================================
// FEATURE A: Shared Group Kitty
// ============================================================================

export const MOCK_GROUP_KITTY: GroupKitty = {
  totalFunded: 6000,
  targetPerPerson: 2000,
  balance: 3120,
  contributions: [
    { userId: 'u_ana', name: 'Ana', amount: 2000, paid: true },
    { userId: 'u_ben', name: 'Ben', amount: 2000, paid: true },
    { userId: 'u_ria', name: 'Ria', amount: 2000, paid: false },
  ],
  transactions: [
    { id: 'tx1', title: 'Hotel — 3 nights', amount: 270000 / 100, paidBy: 'u_ana', category: 'stay', date: '2026-06-10' },
    { id: 'tx2', title: 'Sea Link & local taxis', amount: 45000 / 100, paidBy: 'u_ben', category: 'transport', date: '2026-06-11' },
    { id: 'tx3', title: 'Dinner at Bombay Bar', amount: 35000 / 100, paidBy: 'u_ria', category: 'food', date: '2026-06-10' },
  ],
};

// ============================================================================
// FEATURE B: Local Tipping & Etiquette Calculator
// ============================================================================

export const MOCK_TIPPING_RULES: TippingRule[] = [
  {
    country: 'Japan',
    currency: 'JPY',
    restaurantPercent: '0%',
    taxiPercent: '0%',
    hotelBellhop: '¥0–¥500',
    etiquetteNotes: [
      'Tipping is not customary in Japan; exceptional service is the standard.',
      'Leaving cash on the table can be perceived as insulting — say "gochisosama deshita" instead.',
      'If you must tip (e.g. private tour guide), place money in a clean envelope.',
    ],
  },
  {
    country: 'USA',
    currency: 'USD',
    restaurantPercent: '18–20%',
    taxiPercent: '15–20%',
    hotelBellhop: '$1–$2 per bag',
    etiquetteNotes: [
      'Sit-down restaurants: 18–20% is expected on the pre-tax bill.',
      'Taxis and ride-shares: round up or 15–20%.',
      'Hotel bellhop: $1–$2 per bag; housekeeping $2–$5 per night.',
    ],
  },
  {
    country: 'France',
    currency: 'EUR',
    restaurantPercent: '5–10%',
    taxiPercent: '5–10%',
    hotelBellhop: '€1–€2 per bag',
    etiquetteNotes: [
      'Service compris (service included) is typically in the bill — a small extra tip is appreciated.',
      'Round up taxis to the nearest euro.',
      'Hotel porters: €1–€2 per bag.',
    ],
  },
  {
    country: 'India',
    currency: 'INR',
    restaurantPercent: '10%',
    taxiPercent: 'Round up',
    hotelBellhop: '₹50–₹100',
    etiquetteNotes: [
      '10% is a courteous tip at sit-down restaurants; check if a service charge was added.',
      'Auto-rickshaw and taxi fares: round up to the nearest ₹10.',
      'Hotel bellhop: ₹50–₹100 per bag.',
    ],
  },
];

// ============================================================================
// FEATURE C: VAT & Tax-Free Refund Tracker
// ============================================================================

export const MOCK_TAX_REFUND_CLAIM: TaxRefundClaim = {
  destinationCountry: 'France',
  minSpendThreshold: 100,
  vatRatePercent: 12,
  totalReceipts: 85,
  estimatedRefund: 10.2,
  eligible: false,
  receipts: [
    { id: 'r1', store: 'Galeries Lafayette', amount: 45, stamped: true },
    { id: 'r2', store: 'Le Bon Marché', amount: 40, stamped: false },
  ],
};

// ============================================================================
// FEATURE D: Hourly Micro-Weather & Golden Hour Predictor
// ============================================================================

export const MOCK_MICRO_WEATHER: Record<string, MicroWeatherHour[]> = {
  '2026-06-10': [
    { hour: '06:00', tempC: 25, condition: 'Clear', icon: 'sun', rainChancePercent: 5, uvIndex: 2, isGoldenHour: true },
    { hour: '09:00', tempC: 28, condition: 'Sunny', icon: 'sun', rainChancePercent: 10, uvIndex: 6, isGoldenHour: false },
    { hour: '12:00', tempC: 31, condition: 'Clear', icon: 'sun', rainChancePercent: 10, uvIndex: 9, isGoldenHour: false },
    { hour: '15:00', tempC: 30, condition: 'Partly cloudy', icon: 'cloud-sun', rainChancePercent: 20, uvIndex: 7, isGoldenHour: false },
    { hour: '18:00', tempC: 28, condition: 'Clear', icon: 'sunset', rainChancePercent: 5, uvIndex: 2, isGoldenHour: true },
    { hour: '21:00', tempC: 25, condition: 'Clear', icon: 'moon', rainChancePercent: 5, uvIndex: 0, isGoldenHour: false },
  ],
  '2026-06-11': [
    { hour: '06:00', tempC: 24, condition: 'Heavy rain', icon: 'cloud-rain', rainChancePercent: 85, uvIndex: 1, isGoldenHour: false },
    { hour: '09:00', tempC: 26, condition: 'Heavy rain', icon: 'cloud-rain', rainChancePercent: 80, uvIndex: 2, isGoldenHour: false },
    { hour: '12:00', tempC: 27, condition: 'Heavy rain', icon: 'cloud-rain', rainChancePercent: 75, uvIndex: 3, isGoldenHour: false },
    { hour: '15:00', tempC: 26, condition: 'Rain', icon: 'cloud-rain', rainChancePercent: 70, uvIndex: 3, isGoldenHour: false },
    { hour: '18:00', tempC: 25, condition: 'Rain', icon: 'cloud-rain', rainChancePercent: 60, uvIndex: 1, isGoldenHour: false },
    { hour: '21:00', tempC: 24, condition: 'Cloudy', icon: 'cloud', rainChancePercent: 40, uvIndex: 0, isGoldenHour: false },
  ],
  '2026-06-12': [
    { hour: '06:00', tempC: 25, condition: 'Partly cloudy', icon: 'cloud-sun', rainChancePercent: 25, uvIndex: 2, isGoldenHour: true },
    { hour: '09:00', tempC: 28, condition: 'Partly cloudy', icon: 'cloud-sun', rainChancePercent: 30, uvIndex: 6, isGoldenHour: false },
    { hour: '12:00', tempC: 30, condition: 'Clear', icon: 'sun', rainChancePercent: 20, uvIndex: 9, isGoldenHour: false },
    { hour: '15:00', tempC: 29, condition: 'Partly cloudy', icon: 'cloud-sun', rainChancePercent: 25, uvIndex: 7, isGoldenHour: false },
    { hour: '18:00', tempC: 27, condition: 'Clear', icon: 'sunset', rainChancePercent: 15, uvIndex: 2, isGoldenHour: true },
    { hour: '21:00', tempC: 25, condition: 'Clear', icon: 'moon', rainChancePercent: 10, uvIndex: 0, isGoldenHour: false },
  ],
};

// ============================================================================
// FEATURE E: Transit Pass vs. Single-Ticket Cost Optimizer
// ============================================================================

export const MOCK_TRANSIT_COMPARISONS: TransitComparison[] = [
  { city: 'Mumbai', singleTicketCost: 40, dayPassCost: 110, plannedRidesCount: 3, recommendedOption: 'day_pass', savings: 10 },
  { city: 'Tokyo', singleTicketCost: 220, dayPassCost: 800, plannedRidesCount: 4, recommendedOption: 'single', savings: 80 },
  { city: 'Paris', singleTicketCost: 2.1, dayPassCost: 7.5, plannedRidesCount: 4, recommendedOption: 'day_pass', savings: 0.9 },
  { city: 'Rome', singleTicketCost: 1.5, dayPassCost: 7, plannedRidesCount: 5, recommendedOption: 'day_pass', savings: 0.5 },
];

// ============================================================================
// FEATURE F: Crowd Density & Anti-Tourist Trap Radar
// ============================================================================

export const MOCK_CROWD_LEVELS: CrowdLevel[] = [
  {
    activityId: 'act_4',
    level: 'peak',
    bestHours: 'Before 09:30 AM',
    waitTimeMin: 45,
    localAlternative: { name: 'Sassoon Dock fish market', distance: '1.2 km walk' },
  },
  {
    activityId: 'act_6',
    level: 'moderate',
    bestHours: '02:00 PM – 04:00 PM',
    waitTimeMin: 15,
    localAlternative: { name: 'National Gallery of Modern Art', distance: '2.1 km drive' },
  },
  {
    activityId: 'act_5',
    level: 'low',
    bestHours: 'Anytime (weather permitting)',
    waitTimeMin: 10,
  },
];

// ============================================================================
// FEATURE G: Jet Lag Circadian Shift Planner
// ============================================================================

export const MOCK_JET_LAG_PLAN: JetLagPlan = {
  originTz: 'Asia/Kolkata',
  destTz: 'Asia/Tokyo',
  shiftHours: 4,
  days: [
    {
      dayNumber: 1,
      sleepWindow: 'Sleep by 11:00 PM JST (wake 07:00 AM)',
      sunExposureWindow: '08:00 AM – 10:00 AM',
      caffeineCutoff: 'No coffee after 02:00 PM',
    },
    {
      dayNumber: 2,
      sleepWindow: 'Sleep by 11:30 PM JST (wake 07:00 AM)',
      sunExposureWindow: '08:00 AM – 10:00 AM',
      caffeineCutoff: 'No coffee after 02:00 PM',
    },
    {
      dayNumber: 3,
      sleepWindow: 'Sleep by 12:00 AM JST (wake 07:00 AM)',
      sunExposureWindow: '08:00 AM – 10:00 AM',
      caffeineCutoff: 'No coffee after 03:00 PM',
    },
  ],
};

// ============================================================================
// FEATURE H: International Travel Pharmacy & Medicine Finder
// ============================================================================

export const MOCK_LOCAL_MEDICINES: LocalMedicine[] = [
  { genericName: 'Paracetamol', localBrandName: 'Bufarin', foreignScript: 'バファリン', purpose: 'Pain & fever relief', prescriptionRequired: false },
  { genericName: 'Ibuprofen', localBrandName: 'Ibuprofen A', foreignScript: 'イブ', purpose: 'Anti-inflammatory pain relief', prescriptionRequired: false },
  { genericName: 'Loperamide', localBrandName: 'Stoppa', foreignScript: 'ストッパ', purpose: 'Diarrhea relief', prescriptionRequired: false },
  { genericName: 'Cetirizine', localBrandName: 'Zyrtec Japan', foreignScript: 'ジルテック', purpose: 'Allergy relief', prescriptionRequired: false },
  { genericName: 'Omeprazole', localBrandName: 'Omeprazole OTC', foreignScript: 'オメプラゾール', purpose: 'Heartburn / acid reflux', prescriptionRequired: false },
];

// ============================================================================
// FEATURE I: Accessibility & Mobility Auditor
// ============================================================================

export const MOCK_ACCESSIBILITY_SCORES: AccessibilityScore[] = [
  { activityId: 'act_1', wheelchairAccessible: true, elevatorAvailable: true, steepIncline: false, cobblestonePavement: false, strollerFriendly: true },
  { activityId: 'act_4', wheelchairAccessible: false, elevatorAvailable: false, steepIncline: true, cobblestonePavement: true, strollerFriendly: false },
  { activityId: 'act_6', wheelchairAccessible: true, elevatorAvailable: true, steepIncline: false, cobblestonePavement: false, strollerFriendly: true },
  { activityId: 'act_5', wheelchairAccessible: false, elevatorAvailable: false, steepIncline: false, cobblestonePavement: false, strollerFriendly: false },
];

// ============================================================================
// FEATURE J: Physical Travel Postcard Dispatcher
// ============================================================================

export const MOCK_POSTCARD_DESIGN: PostcardDesign = {
  photoUrl: 'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?q=80&w=800&auto=format&fit=crop',
  message: 'Wish you were here! The Sea Link at dusk is magical.',
  recipientName: 'Mom',
  recipientAddress: '123 Marine Drive, Mumbai, Maharashtra 400020, India',
  stampTheme: 'Vintage travel',
  fontStyle: 'Courier Prime',
};

// ============================================================================
// FEATURE K: Group Polls & Decider Roulette
// ============================================================================

export const MOCK_GROUP_POLLS: GroupPoll[] = [
  {
    id: 'poll_1',
    tripId: MOCK_TRIP_ID,
    question: 'Where to eat dinner tonight?',
    options: [
      { id: 'opt_a', text: 'Bombay Bar & Kitchen', votes: ['u_ana'] },
      { id: 'opt_b', text: 'Street food at Juhu', votes: ['u_ben', 'u_ria'] },
      { id: 'opt_c', text: 'Hotel rooftop grill', votes: [] },
    ],
    isOpen: true,
  },
  {
    id: 'poll_2',
    tripId: MOCK_TRIP_ID,
    question: 'Morning activity on day 3?',
    options: [
      { id: 'opt_a', text: 'Marine Drive sunrise stroll', votes: ['u_ana', 'u_ria'] },
      { id: 'opt_b', text: 'Sleep in & late breakfast', votes: ['u_ben'] },
    ],
    isOpen: true,
    isRouletteTriggered: true,
  },
];

// ============================================================================
// FEATURE L: Local Food Decoder & Allergen Lens
// ============================================================================

export const MOCK_FOOD_DISHES: FoodDishInfo[] = [
  {
    localName: 'Okonomiyaki',
    englishName: 'Japanese savory pancake',
    foreignScript: 'お好み焼き',
    ingredients: ['cabbage', 'flour', 'egg', 'pork belly', 'okonomiyaki sauce', 'mayo', 'bonito flakes'],
    isVegetarian: false,
    isHalal: false,
    allergens: ['wheat', 'egg', 'fish'],
    cautionFlag: 'Contains bonito (fish) flakes and pork.',
  },
  {
    localName: 'Khao Soi',
    englishName: 'Northern Thai curry noodle soup',
    foreignScript: 'ข้าวซอย',
    ingredients: ['egg noodles', 'curry paste', 'coconut milk', 'chicken', 'pickled mustard greens'],
    isVegetarian: false,
    isHalal: false,
    allergens: ['gluten', 'dairy', 'peanuts'],
    cautionFlag: 'Topped with fried crispy noodles and often peanut garnish.',
  },
  {
    localName: 'Boeuf Bourguignon',
    englishName: 'French beef stew in red wine',
    foreignScript: 'Bœuf Bourguignon',
    ingredients: ['beef', 'red wine', 'carrots', 'onions', 'mushrooms', 'beef stock', 'butter'],
    isVegetarian: false,
    isHalal: false,
    allergens: ['gluten', 'dairy'],
    cautionFlag: 'Cooked with red wine and beef stock.',
  },
  {
    localName: 'Vada Pav',
    englishName: 'Spiced potato fritter in a bun',
    foreignScript: 'वडा पाव',
    ingredients: ['potato', 'gram flour', 'green chilies', 'garlic', 'pav bun', 'chutney'],
    isVegetarian: true,
    isHalal: true,
    allergens: ['gluten'],
  },
];



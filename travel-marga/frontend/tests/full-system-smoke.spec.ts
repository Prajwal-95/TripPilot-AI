import { test, expect } from '@playwright/test';
import type { Route } from '@playwright/test';

/**
 * Full-system smoke test for TripPilot AI.
 *
 * Loads /trips/[id] with a complete set of mocked API responses covering every
 * feature (itinerary + maps, weather, drive album, group chat, live trip mode,
 * trip story, expenses, polls, smart packing) on both Desktop (1440x900) and
 * Mobile (375x812). Verifies the interactive controls open without React hook
 * or runtime console errors and that there is zero horizontal overflow.
 *
 * Also checks /community renders its safety filter pills and the traveler
 * profile modal opens cleanly.
 */

const API_BASE = 'http://localhost:8000/api/v1';
const TRIP_ID = 'trip_mumbai';
const DRIVE_URL = 'https://drive.google.com/drive/folders/smoke-album';
const SUPABASE_HOST = 'https://hmyenwkqssknqcboatuz.supabase.co';
const AUTH_COOKIE = 'sb-hmyenwkqssknqcboatuz-auth-token';

// Console/page errors that are expected in a mocked, offline-ish environment
// (real Supabase project is unreachable / no realtime socket). These are not
// application defects.
const BENIGN = [
  /supabase/i,
  /realtime/i,
  /websocket/i,
  /failed to fetch/i,
  /net::err/i,
  /resizeobserver/i,
  /download the react devtools/i,
  /the above error occurred/i,
  /preloaded but not used/i,
  /favicon/i,
  /failed to load resource/i,
];

function isBenign(msg: string): boolean {
  return BENIGN.some((re) => re.test(msg));
}

const trip = {
  id: TRIP_ID,
  owner_id: 'u_ana',
  title: 'Mumbai Long Weekend',
  destination: 'Mumbai, India',
  start_date: '2026-06-10',
  end_date: '2026-06-12',
  travelers: 3,
  budget_minor: 3000000,
  currency: 'INR',
  member_count: 3,
  caller_role: 'owner',
  group_preference: 'both',
  shared_drive_url: DRIVE_URL,
  shared_drive_label: 'Trip Album',
};

const itinerary = {
  current_version: {
    days: [
      {
        id: 'day_1',
        day_index: 1,
        date: '2026-06-10',
        theme: 'City Highlights',
        activities: [
          { id: 'act_1', day_id: 'day_1', position: 1, name: 'Gateway of India', category: 'sightseeing', start_time: '09:00', duration_min: 60, estimated_cost_minor: 0, location_name: 'Gateway of India, Mumbai', lat: 18.922, lng: 72.8347, location_unverified: false, notes: 'Go early to beat crowds', priority: 'must_see' },
          { id: 'act_2', day_id: 'day_1', position: 2, name: 'Colaba Cafe', category: 'food', start_time: '11:00', duration_min: 45, estimated_cost_minor: 50000, location_name: 'Colaba, Mumbai', lat: 18.914, lng: 72.832, location_unverified: false, notes: '', priority: 'flexible' },
          { id: 'act_3', day_id: 'day_1', position: 3, name: 'Souvenir Lane', category: 'culture', start_time: '13:00', duration_min: 30, estimated_cost_minor: 20000, location_name: 'Colaba Causeway', lat: 18.91, lng: 72.83, location_unverified: false, notes: '', priority: 'optional' },
        ],
      },
      {
        id: 'day_2',
        day_index: 2,
        date: '2026-06-11',
        theme: 'Nature & Cafes',
        activities: [
          { id: 'act_4', day_id: 'day_2', position: 1, name: 'Elephanta Caves', category: 'nature', start_time: '08:30', duration_min: 120, estimated_cost_minor: 40000, location_name: 'Elephanta Island', lat: 18.963, lng: 72.931, location_unverified: false, notes: 'Ferry ride', priority: 'must_see' },
        ],
      },
    ],
  },
};

const liveWeather = {
  destination: 'Mumbai, India',
  resolved_location: { name: 'Mumbai', country: 'India', latitude: 19.076, longitude: 72.8777 },
  forecast_mode: 'live',
  message: '',
  current: { temperature_2m: 31, apparent_temperature: 33, relative_humidity_2m: 70, weather_code: 2, condition: 'Partly Cloudy', icon: 'cloud-sun', wind_speed_10m: 12, rain_alert: false },
  days: [
    { date: '2026-06-10', day_index: 1, day_label: 'Day 1', weather_code: 61, condition: 'Light Rain', icon: 'cloud-rain', temp_max: 29, temp_min: 24, precipitation_probability_max: 75, rain_alert: true, sunrise: '2026-06-10T06:00', sunset: '2026-06-10T19:00' },
    { date: '2026-06-11', day_index: 2, day_label: 'Day 2', weather_code: 0, condition: 'Clear Sky', icon: 'sun', temp_max: 32, temp_min: 25, precipitation_probability_max: 5, rain_alert: false, sunrise: '2026-06-11T06:00', sunset: '2026-06-11T19:00' },
  ],
  source: 'open-meteo',
};

const liveStatus = {
  latest_member_statuses: [],
  recent_checkins: [],
  emergency_info: { police: ['100'], ambulance: ['102'], women_helpline: ['1091'], tourist_helpline: ['1363'], safety_tip: 'Keep emergency numbers handy.' },
};

const story = {
  title: 'Mumbai Long Weekend',
  content: 'Hook line!\n\nSlide 1: Day 1 — City Highlights\nSlide 2: Day 2 — Nature & Cafes\n\n#Mumbai #TravelDiaries',
  hashtags: ['#Mumbai', '#TravelDiaries'],
  format: 'instagram',
  tone: 'adventurous',
  word_count: 20,
};

const expenseSummary = { trip_id: TRIP_ID, currency: 'INR', total_spend: 0, category_breakdown: {}, member_balances: [], settlements: [], expenses: [] };
const packingList = {
  personal_items: [
    { id: 'pk1', trip_id: TRIP_ID, scope: 'personal', owner_user_id: null, category: 'essentials', item_name: 'Wallet', quantity: 1, is_packed: false, claimed_by_id: null, claimed_by_name: null, created_at: '2026-06-01T00:00:00Z' },
    { id: 'pk2', trip_id: TRIP_ID, scope: 'personal', owner_user_id: null, category: 'clothing', item_name: 'T-Shirts', quantity: 3, is_packed: true, claimed_by_id: null, claimed_by_name: null, created_at: '2026-06-01T00:00:00Z' },
    { id: 'pk3', trip_id: TRIP_ID, scope: 'personal', owner_user_id: null, category: 'electronics', item_name: 'Phone Charger', quantity: 1, is_packed: false, claimed_by_id: null, claimed_by_name: null, created_at: '2026-06-01T00:00:00Z' },
  ],
  group_items: [],
};
const groupChat = { trip_id: TRIP_ID, member_count: 3, members: [], messages: [] };
const safetyBriefing = {
  destination: 'Mumbai, India',
  focus: 'general',
  group_preference: 'both',
  ladies_only_tailored: false,
  generated_at: '2026-06-01T00:00:00Z',
  source: 'llm',
  common_scams: [{ title: 'Unmetered taxi', how_it_works: 'Driver refuses the meter.', how_to_avoid: 'Use a verified app.' }],
  cultural_etiquette: [{ title: 'Temple dress', detail: 'Cover shoulders and knees.' }],
  transport_and_women_safety: [{ title: 'Use ride-hailing apps', detail: 'Share your trip with the group.' }],
  money_and_tipping: [{ title: 'UPI & cash', detail: 'UPI is everywhere; carry some cash.' }],
};
const meetupActive = {
  active: true,
  meetup: {
    trip_id: TRIP_ID,
    place_name: 'Colaba Causeway Clock Tower',
    landmark_note: 'By the blue clock',
    lat: 18.91,
    lng: 72.83,
    meet_at: new Date(Date.now() + 25 * 60 * 1000).toISOString(),
    pinned_by_id: 'u_ana',
    pinned_by_name: 'Ana',
    is_active: true,
    updated_at: new Date().toISOString(),
  },
};
const localFoodGuide = {
  destination: 'Mumbai, India',
  day_number: null,
  dietary: 'all',
  generated_at: new Date().toISOString(),
  source: 'llm',
  must_try_dishes: [
    { name: 'Pav Bhaji', description: 'Buttered mashed-veg curry with pav buns.', dietary_tag: 'veg', spice_level: 'Medium', best_time: 'Snack', estimated_price: '₹60–₹120' },
    { name: 'Bombay Duck Fry', description: 'Crisp fried fish, a coastal classic.', dietary_tag: 'non_veg', spice_level: 'Spicy', best_time: 'Dinner', estimated_price: '₹250–₹400' },
  ],
  recommended_spots: [
    { spot_name: 'Sardar Pav Bhaji', specialty_dish: 'Pav Bhaji', neighborhood: 'Kala Ghoda', price_tier: 'Budget', dietary_tag: 'veg', why_go: 'Legendary local institution near the art district.' },
    { spot_name: 'Mahesh Lunch Home', specialty_dish: 'Bombay Duck', neighborhood: 'Fort', price_tier: 'Mid-Range', dietary_tag: 'non_veg', why_go: 'Authentic coastal seafood close to your route.' },
  ],
};
const timingAdvisor = {
  destination: 'Mumbai, India',
  day_number: 1,
  date: '2026-06-01',
  generated_at: new Date().toISOString(),
  source: 'llm',
  golden_hour_window: '05:30 PM – 06:15 PM',
  morning_golden_hour_window: '06:15 AM – 07:00 AM',
  headline_insight: 'Move the Gateway of India to 5:15 PM for sunset golden hour and shift the museum into the midday heat peak.',
  stop_insights: [
    { activity_id: 'act_1', title: 'Gateway of India', current_slot: '13:00 – 14:00', recommended_slot: '05:15 PM – 06:15 PM', crowd_level: 'peak', heat_risk: 'moderate', is_golden_hour_pick: true, tip: 'Best sunset lighting at 5:45 PM.' },
    { activity_id: 'act_2', title: 'Chhatrapati Shivaji Museum', current_slot: '14:00 – 15:00', recommended_slot: '12:30 PM – 01:30 PM', crowd_level: 'moderate', heat_risk: 'low', is_golden_hour_pick: false, tip: 'A cool, shaded midday escape.' },
    { activity_id: 'act_3', title: 'Colaba Causeway Market', current_slot: '11:00 – 12:00', recommended_slot: '04:30 PM – 05:15 PM', crowd_level: 'peak', heat_risk: 'high', is_golden_hour_pick: false, tip: 'Shade is limited at midday — go late afternoon and carry water.' },
  ],
  optimized_activities: [
    { id: 'act_2', title: 'Chhatrapati Shivaji Museum', category: 'culture', start_time: '12:30', end_time: '13:30', priority: 'flexible', lat: null, lng: null, notes: '', position: 0 },
    { id: 'act_3', title: 'Colaba Causeway Market', category: 'sightseeing', start_time: '16:30', end_time: '17:15', priority: 'flexible', lat: null, lng: null, notes: '', position: 1 },
    { id: 'act_1', title: 'Gateway of India', category: 'sightseeing', start_time: '17:15', end_time: '18:15', priority: 'must_see', lat: null, lng: null, notes: '', position: 2 },
  ],
};

async function json(page: any, pattern: string, body: unknown, status = 200) {
  await page.route(pattern, async (route: Route) => {
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
}

async function installSupabaseMocks(page: any) {
  // Realtime uses a WebSocket (not interceptable by page.route) — it will fail
  // to connect and log benign errors that we filter out.
  // Auth user endpoint (supabase.auth.getUser()).
  await page.route(`${SUPABASE_HOST}/auth/v1/user`, async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'u_ana',
        aud: 'authenticated',
        role: 'authenticated',
        email: 'ana@example.com',
        email_confirmed_at: '2026-01-01T00:00:00Z',
        app_metadata: { provider: 'email', providers: ['email'] },
        user_metadata: { display_name: 'Ana' },
        identities: [],
        created_at: '2026-01-01T00:00:00Z',
      }),
    });
  });
  // Any other Supabase REST/realtime HTTP call -> empty result.
  await page.route(`${SUPABASE_HOST}/**`, async (route: Route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
}

async function installMocks(page: any) {
  await installSupabaseMocks(page);
  // Catch-all first (specific routes registered later take precedence).
  await page.route('**/api/v1/**', async (route: Route) => {
    const method = route.request().method();
    const body = method === 'GET' ? [] : {};
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });

  const t = (suffix: string) => `**/api/v1/trips/${TRIP_ID}/${suffix}`;
  await json(page, `**/api/v1/trips/${TRIP_ID}`, trip);
  await json(page, t('itinerary'), itinerary);
  await json(page, t('live-weather'), liveWeather);
  await json(page, t('live'), liveStatus);
  await json(page, t('live/checkin'), liveStatus);
  await json(page, t('live/location-ping'), { is_delayed: true, delay_minutes: 25, next_stop_id: 'act_2', reason: 'You are behind schedule.' });
  await json(page, t('live/reorganize'), {
    summary_reason: 'Tightened the must-see stops.',
    updated_today_activities: [itinerary.current_version.days[0].activities[0]],
    moved_to_tomorrow: [],
    dropped_activities: [itinerary.current_version.days[0].activities[2]],
  });
  await json(page, t('live/apply-reorganization'), { day_number: 1, updated_count: 1, moved_count: 0, applied: true });
  await json(page, t('live/cab-card'), { english: 'Please take me to the Gateway of India', local: 'कृपया मुझे गेटवे ऑफ इंडिया ले चलें', phonetic: 'Kripya mujhe Gateway of India le chalें', language: 'Hindi' });
  await json(page, t('story/generate'), story);
  await json(page, t('safety-briefing/generate'), safetyBriefing);
  await json(page, t('meetup'), meetupActive);
  await json(page, t('local-food/generate'), localFoodGuide);
  await json(page, t('timing-advisor/analyze'), timingAdvisor);
  // Offline Zero-Signal Survival Pack (.html attachment).
  await page.route(`**/api/v1/trips/${TRIP_ID}/survival-pack`, async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      headers: {
        'content-disposition': 'attachment; filename="mumbai-long-weekend-offline-survival-pack.html"',
      },
      body: '<!doctype html><html><head><meta charset="utf-8"><title>Offline Survival Pack</title></head><body><h1>Mumbai Long Weekend</h1><p>Offline Zero-Signal Survival Pack</p></body></html>',
    });
  });
  await json(page, t('split'), expenseSummary);
  await json(page, t('split/settle'), {});
  await json(page, t('settlement'), { trip_id: TRIP_ID, net_balances: {}, transfers: [] });
  await json(page, t('settlement/upi-uri'), { uri: '', raw: '' });
  await json(page, t('group-polls'), []);
  await json(page, t('activity-votes'), []);
  await json(page, t('packing'), packingList);
  await json(page, t('packing/items'), []);
  await json(page, t('packing/summary'), { total_items: 0, packed_items: 0, completion_pct: 0, by_category: {} });
  await json(page, t('chat'), groupChat);
  await json(page, t('members'), []);
  await json(page, t('messages'), []);
  await json(page, t('expenses'), []);
  await json(page, t('bookings'), { items: [], count: 0 });
  await json(page, t('emergency'), { country_code: 'IN', numbers: [] });
  await json(page, t('safety/profiles'), []);
  await json(page, t('quests'), []);
  await json(page, t('wrapped'), {});
  await json(page, t('votes/summary'), []);
  await json(page, t('weather/forecast'), { trip_id: TRIP_ID, forecasts: [], conflicts: [], total_conflicts: 0 });
  await json(page, t('optimize'), { day_id: '', optimized_order: [], total_distance_m: 0, applied: false });
}

async function noHorizontalOverflow(page: any) {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(dims.scrollWidth, `horizontal overflow: scrollWidth=${dims.scrollWidth} innerWidth=${dims.innerWidth}`).toBeLessThanOrEqual(dims.innerWidth + 1);
}

function watchErrors(page: any) {
  const errors: string[] = [];
  page.on('console', (msg: any) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (!isBenign(text)) errors.push(`console.error: ${text}`);
    }
  });
  page.on('pageerror', (err: any) => {
    const text = String(err?.message ?? err);
    if (!isBenign(text)) errors.push(`pageerror: ${text}`);
  });
  return errors;
}

async function authSeed(page: any) {
  await page.goto('/login');
  // supabase-js reads the session from this cookie (base64url JSON, "base64-"
  // prefixed) and the Next middleware only checks for its presence.
  const future = Math.floor(Date.now() / 1000) + 60 * 60 * 24;
  const session = {
    access_token: 'smoke-access-token',
    refresh_token: 'smoke-refresh-token',
    expires_at: future,
    expires_in: 3600,
    token_type: 'bearer',
    user: { id: 'u_ana', aud: 'authenticated', role: 'authenticated', email: 'ana@example.com', app_metadata: {}, user_metadata: { display_name: 'Ana' } },
  };
  const encoded = 'base64-' + Buffer.from(JSON.stringify(session)).toString('base64url');
  await page.context().addCookies([
    { name: AUTH_COOKIE, value: encoded, domain: 'localhost', path: '/' },
    { name: 'travel-marga_session', value: '1', domain: 'localhost', path: '/' },
  ]);
  await page.evaluate(() => {
    localStorage.setItem('travel-marga_token', 'smoke-access-token');
    localStorage.setItem('travel-marga-auth', JSON.stringify({ accessToken: 'smoke-access-token', isAuthenticated: true, user: { id: 'u_ana', display_name: 'Ana' }, version: 0 }));
  });
}

const VIEWPORTS = [
  { name: 'desktop-1440x900', width: 1440, height: 900 },
  { name: 'mobile-375x812', width: 375, height: 812 },
];

for (const vp of VIEWPORTS) {
  test.describe(`Full-system smoke — ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('trip page renders all features without console errors or overflow', async ({ page }) => {
      const errors = watchErrors(page);
      test.setTimeout(60000);
      await authSeed(page);
      await installMocks(page);

      await page.goto(`/trips/${TRIP_ID}`);
      await page.waitForLoadState('domcontentloaded');

      // --- Itinerary & Maps ---
      await expect(page.getByText('Gateway of India').first()).toBeVisible();
      await expect(page.getByText('Must-See').first()).toBeVisible();
      await expect(page.getByText('Flexible').first()).toBeVisible();
      await expect(page.getByText('Optional').first()).toBeVisible();
      await expect(page.getByRole('link', { name: 'View Full Day Route' }).first()).toBeVisible();
      await expect(page.getByRole('button', { name: /Export Calendar/ }).first()).toBeVisible();
      await expect(page.getByRole('button', { name: /Save PDF/ }).first()).toBeVisible();
      // --- Offline Zero-Signal Survival Pack (one-click .html download) ---
      const survivalBtn = page.getByRole('button', { name: /Offline Survival Pack/ }).first();
      await expect(survivalBtn).toBeVisible();
      const downloadPromise = page.waitForEvent('download');
      await survivalBtn.click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toBe('mumbai-long-weekend-offline-survival-pack.html');
      await expect(page.getByText(/Offline Survival Pack saved!/).first()).toBeVisible();
      // Google Maps external links present on activity cards.
      expect(await page.locator('a[href*="google.com/maps"]').count()).toBeGreaterThan(0);

      // --- Weather & Drive Album ---
      await expect(page.getByText('Live Destination Weather').first()).toBeVisible();
      await expect(page.getByText(/Rain Expected/).first()).toBeVisible();
      await expect(page.getByText('Trip Album').first()).toBeVisible();

      await noHorizontalOverflow(page);

      // --- Group Chat drawer (includes Group Polls "Create poll" control) ---
      await page.getByRole('button', { name: /Open trip group chat/ }).click();
      await expect(page.getByRole('heading', { name: 'Trip Group Chat' }).first()).toBeVisible();
      await expect(page.getByRole('button', { name: /Create poll/ }).first()).toBeVisible();
      await page.getByRole('button', { name: /Close group chat/ }).click();

      // --- Live Trip Mode (Simulate Delay + Show Cab Driver) ---
      await page.getByRole('button', { name: /Live Trip Mode/ }).first().click();
      await expect(page.getByText('One-Tap Check-In').first()).toBeVisible();
      // Offline Survival Pack export is also available inside Live Trip Mode.
      await expect(page.getByRole('button', { name: /Offline Survival Pack/ }).first()).toBeVisible();
      await page.getByRole('button', { name: /Simulate Delay|Re-Optimize Now/ }).first().click();
      await expect(page.getByText('Adjusted Plan Preview').first()).toBeVisible({ timeout: 8000 });
      await page.getByRole('button', { name: /Close preview/ }).click();
      // Show Cab Driver card (first stop).
      await page.getByRole('button', { name: /Show Cab Driver/ }).first().click();
      await expect(page.getByText('Show the driver').first()).toBeVisible();
      await page.getByRole('button', { name: /Close/ }).last().click();
      await page.getByRole('button', { name: /Close live mode/ }).click();

      await noHorizontalOverflow(page);

      // --- Trip Story & Captions (generate Instagram recap) ---
      await page.getByRole('button', { name: /Trip Story/ }).first().click();
      await expect(page.getByText('Trip Story & Captions').first()).toBeVisible();
      await page.getByRole('button', { name: /Generate Recap/ }).click();
      const textarea = page.locator('textarea').first();
      await expect(textarea).toBeVisible({ timeout: 8000 });
      expect(await textarea.inputValue()).toContain('Slide 1');
      await expect(page.getByRole('button', { name: /Copy to Clipboard/ }).first()).toBeVisible();
      await page.getByRole('button', { name: /Close story generator/ }).click();

      // --- Safety & Scam Guide ("Know Before You Go") ---
      await page.getByRole('button', { name: /Safety & Scam Guide/ }).first().click();
      await expect(page.getByText('Common Scams & How to Avoid Them').first()).toBeVisible({ timeout: 8000 });
      await expect(page.getByText('Cultural Etiquette & Dress Code').first()).toBeVisible();
      await expect(page.getByText('Safe Transit & Personal Security').first()).toBeVisible();
      await expect(page.getByText('Money, Cash & Tipping').first()).toBeVisible();
      await expect(page.getByRole('button', { name: /Share Summary to Group Chat/ }).first()).toBeVisible();
      await page.getByRole('button', { name: /Close safety guide/ }).click();

      // --- Meetup Point & Live Countdown pin ---
      await expect(page.getByText('Colaba Causeway Clock Tower').first()).toBeVisible();
      await expect(page.getByText(/Meet in|Meetup time!/).first()).toBeVisible();
      await expect(page.getByRole('link', { name: /Walking Directions/ }).first()).toBeVisible();
      // Editor quick-pin / edit composer with time presets.
      await page.getByRole('button', { name: /^Edit$/ }).first().click();
      await expect(page.getByRole('button', { name: /In 15m/ }).first()).toBeVisible();
      await expect(page.getByRole('button', { name: /In 1h/ }).first()).toBeVisible();
      await page.getByRole('button', { name: /Close meetup composer/ }).click();

      // --- Local Food & Must-Try Dishes drawer ---
      await page.getByRole('button', { name: /^Local Food$/ }).first().click();
      await expect(page.getByText('Must-Try Local Dishes').first()).toBeVisible({ timeout: 8000 });
      await expect(page.getByText('Where to Eat Near Your Route').first()).toBeVisible();
      await expect(page.getByText('Sardar Pav Bhaji').first()).toBeVisible();
      await expect(page.getByText('Pav Bhaji').first()).toBeVisible();
      await expect(page.getByRole('link', { name: /Open in Google Maps/ }).first()).toBeVisible();
      await expect(page.getByRole('button', { name: /\+ Add to Day 1/ }).first()).toBeVisible();
      await page.getByRole('button', { name: /Close local food guide/ }).click();

      // --- Crowd-Beat & Golden Hour timing drawer ---
      await page.getByRole('button', { name: /Crowd-Beat & Golden Hour/ }).first().click();
      await expect(page.getByText(/Golden Hour Pick/).first()).toBeVisible({ timeout: 8000 });
      await expect(page.getByText('Peak Crowd').first()).toBeVisible();
      await expect(page.getByText('High Midday Heat').first()).toBeVisible();
      await expect(page.getByRole('button', { name: /Apply Optimized Clock Times/ }).first()).toBeVisible();
      await page.getByRole('button', { name: /Close timing advisor/ }).click();

      // --- Expense Splitter / Smart Packing render inline ---
      await expect(page.getByText(/Expense/i).first()).toBeVisible();
      await expect(page.getByText(/Packing/i).first()).toBeVisible();

      // --- Packing: Still-Missing filter + Doorstep Roll-Call ---
      await page.getByRole('button', { name: /Packing & Group Checklist/ }).click();
      // "Still Missing" filter hides the already-packed T-Shirts.
      await page.getByRole('button', { name: /Still Missing/ }).click();
      await expect(page.getByText('Wallet').first()).toBeVisible();
      await expect(page.getByText('T-Shirts').first()).toHaveCount(0);
      // Roll-Call steps through each item and shows the summary.
      await page.getByRole('button', { name: /Verify All Items \(Roll-Call\)/ }).click();
      await expect(page.getByText('Item 1 of 3')).toBeVisible();
      await page.getByRole('button', { name: /Taken \/ In Bag/ }).click();
      await expect(page.getByText('Item 2 of 3')).toBeVisible();
      await page.getByRole('button', { name: /Not Yet \/ Skip/ }).click();
      await expect(page.getByText('Item 3 of 3')).toBeVisible();
      await page.getByRole('button', { name: /Taken \/ In Bag/ }).click();
      await expect(page.getByText(/Item Still Missing|Items Still Missing/).first()).toBeVisible();
      await expect(page.getByRole('button', { name: /Mark Taken Now/ }).first()).toBeVisible();
      await page.getByRole('button', { name: /Close roll-call/ }).click();
      // Back to all items.
      await page.getByRole('button', { name: 'All Items', exact: true }).click();

      await noHorizontalOverflow(page);

      expect(errors, `unexpected console/page errors:\n${errors.join('\n')}`).toEqual([]);
    });

    test('community page renders safety filter pills and profile modal', async ({ page }) => {
      const errors = watchErrors(page);
      test.setTimeout(60000);
      await authSeed(page);
      await installSupabaseMocks(page);
      await page.route('**/api/v1/**', async (route: Route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      });
      // listTrips() expects { items: [...] } — registered after the catch-all so
      // it takes precedence for GET /trips.
      await json(page, '**/api/v1/trips', { items: [], count: 0 });

      await page.goto('/community');
      await page.waitForLoadState('domcontentloaded');

      await expect(page.getByText('All', { exact: true }).first()).toBeVisible();
      await expect(page.getByText('Both', { exact: true }).first()).toBeVisible();
      await noHorizontalOverflow(page);

      expect(errors, `unexpected console/page errors:\n${errors.join('\n')}`).toEqual([]);
    });
  });
}
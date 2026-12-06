import { test, expect, type Page } from '@playwright/test';

// ---------------------------------------------------------------------------
// Production dark-SaaS verification for /trips/[id].
// Mocks Supabase auth + the trips REST API so the protected page renders a
// full itinerary offline, then asserts the Part 4 acceptance criteria on both
// Desktop (1440x900) and Mobile (375x812).
// ---------------------------------------------------------------------------
const BASE = process.env.PW_BASE_URL || 'http://localhost:3001';
const TRIP_ID = '11111111-1111-1111-1111-111111111111';

const b64url = (obj: unknown) =>
  Buffer.from(JSON.stringify(obj)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const nowSec = Math.floor(Date.now() / 1000);
const ACCESS_TOKEN = `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({
  sub: 'u_test',
  email: 'test@example.com',
  exp: nowSec + 3600,
  iat: nowSec,
})}.signature`;

const USER = {
  id: 'u_test',
  email: 'test@example.com',
  aud: 'authenticated',
  role: 'authenticated',
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: { display_name: 'Test Traveler' },
  created_at: new Date(nowSec * 1000).toISOString(),
};

const SESSION = {
  access_token: ACCESS_TOKEN,
  refresh_token: 'fake-refresh-token',
  expires_in: 3600,
  expires_at: nowSec + 3600,
  token_type: 'bearer',
  user: USER,
};

const TRIP = {
  id: TRIP_ID,
  owner_id: 'u_test',
  title: 'Goa Coastal Escape',
  destination: 'Goa, India',
  start_date: '2026-12-20',
  end_date: '2026-12-22',
  travelers: 2,
  budget_minor: 150000,
  currency: 'INR',
  preferences: { pace: 'relaxed', trip_style: ['comfortable'], max_places_per_day: 4 },
  member_count: 2,
  caller_role: 'owner',
  shared_drive_url: null,
  shared_drive_label: null,
  created_at: new Date(nowSec * 1000).toISOString(),
  updated_at: new Date(nowSec * 1000).toISOString(),
};

const ACTIVITIES = [
  {
    id: 'act_1', day_id: 'day_1', position: 1, name: 'Baga Beach Sunrise Walk',
    category: 'nature', start_time: '07:00', duration_min: 90, estimated_cost_minor: 0,
    location_name: 'Baga Beach, Goa', lat: 15.5, lng: 73.8, priority: 'must_see', notes: 'Arrive early for quiet sands.',
  },
  {
    id: 'act_2', day_id: 'day_1', position: 2, name: 'Fort Aguada Lighthouse',
    category: 'sightseeing', start_time: '10:00', duration_min: 120, estimated_cost_minor: 5000,
    location_name: 'Fort Aguada, Goa', lat: 15.49, lng: 73.77, priority: 'flexible', notes: 'Great photo spot.',
  },
];

const ITINERARY = {
  current_version: {
    id: 'ver_1', trip_id: TRIP_ID, version_number: 1, source: 'ai', is_current: true,
    created_at: new Date(nowSec * 1000).toISOString(),
    days: [
      { id: 'day_1', date: '2026-12-20', day_index: 1, theme: 'Beaches & Forts', activities: ACTIVITIES },
      { id: 'day_2', date: '2026-12-21', day_index: 2, theme: 'Markets & Cafes', activities: [] },
    ],
  },
  versions: [],
};

const WEATHER = {
  destination: 'Goa, India',
  resolved_location: { name: 'Goa', country: 'India', latitude: 15.5, longitude: 73.8 },
  forecast_mode: 'live',
  message: '',
  current: {
    temperature_2m: 30, apparent_temperature: 32, relative_humidity_2m: 70,
    weather_code: 1, condition: 'Sunny', icon: 'sun', wind_speed_10m: 12, rain_alert: false,
  },
  days: [
    { date: '2026-12-20', day_index: 1, day_label: 'Sun', weather_code: 1, condition: 'Sunny', icon: 'sun', temp_max: 31, temp_min: 22, precipitation_probability_max: 5, rain_alert: false, sunrise: '06:50', sunset: '18:10' },
  ],
  source: 'open-meteo',
};

const MEETUP = {
  active: true,
  meetup: {
    trip_id: TRIP_ID,
    place_name: 'railway station belagavi',
    landmark_note: 'Near the main entrance clock tower',
    lat: null,
    lng: null,
    meet_at: new Date(nowSec * 1000 + 45 * 60 * 1000).toISOString(),
    pinned_by_id: 'u_test',
    pinned_by_name: 'Test Traveler',
    is_active: true,
    updated_at: new Date(nowSec * 1000).toISOString(),
  },
};

async function mockApis(page: Page) {
  // Abort the intro video so the login form reveals immediately (otherwise it
  // stays hidden until the ~long video nearly finishes).
  await page.route('**/videos/**', (route) => route.abort());
  await page.route('**/auth/v1/token**', (route) => route.fulfill({ status: 200, json: SESSION }));
  await page.route('**/auth/v1/user**', (route) => route.fulfill({ status: 200, json: USER }));
  await page.route('**/rest/v1/profiles**', (route) => route.fulfill({ status: 200, json: [] }));
  const API = `http://localhost:8000/api/v1/trips/${TRIP_ID}`;
  await page.route(API, (route) => route.fulfill({ status: 200, json: TRIP }));
  await page.route(`${API}/itinerary`, (route) => route.fulfill({ status: 200, json: ITINERARY }));
  await page.route(`${API}/activity-votes`, (route) => route.fulfill({ status: 200, json: [] }));
  await page.route(`${API}/applications`, (route) => route.fulfill({ status: 200, json: [] }));
  await page.route(`${API}/live-weather`, (route) => route.fulfill({ status: 200, json: WEATHER }));
  // Meetup pin (GET returns the saved pin; PUT echoes it back so the hero card
  // renders the persisted "railway station belagavi" and survives a reload).
  await page.route(`${API}/meetup`, (route) => {
    if (route.request().method() === 'PUT') {
      return route.fulfill({ status: 200, json: MEETUP });
    }
    return route.fulfill({ status: 200, json: MEETUP });
  });
}

async function openTrip(page: Page) {
  await mockApis(page);
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  // The login form is hidden (pointer-events:none) until its intro-video reveal
  // fires, which only happens after React hydrates. Wait for that before
  // interacting so the controlled inputs don't get reset mid-fill.
  await page.waitForFunction(
    () => {
      const btn = document.querySelector('button[type="submit"]');
      if (!btn) return false;
      const container = btn.closest('div[class*="pointer-events"]') as HTMLElement | null;
      return container ? getComputedStyle(container).pointerEvents === 'auto' : true;
    },
    { timeout: 25_000 },
  );
  await page.locator('#email').fill('test@example.com');
  await page.locator('#password').fill('secret123');
  await page.locator('input[type="checkbox"]').first().check();
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL('**/dashboard', { timeout: 30_000 });
  await page.goto(`${BASE}/trips/${TRIP_ID}`, { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Goa Coastal Escape').first()).toBeVisible({ timeout: 20_000 });
}

function rgbOf(hex: string): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgb(${r}, ${g}, ${b})`;
}

const WHITE = rgbOf('#FFFFFF');
const INK = rgbOf('#0A0A0A');

for (const vp of [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 375, height: 812 },
]) {
  test.describe(`/trips/[id] light SaaS @ ${vp.name} ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('crisp white surfaces, bold black type, MapPin, bordered buttons, no overflow/errors', async ({ page }, testInfo) => {
      test.setTimeout(90_000);
      const errors: string[] = [];
      page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
      page.on('pageerror', (err) => errors.push(err.message));

      await openTrip(page);

      // 1) Canvas is crisp pure white (#FFFFFF).
      const canvasBg = await page.evaluate(() => {
        const el = document.querySelector('div.min-h-screen');
        return el ? getComputedStyle(el).backgroundColor : null;
      });
      expect(canvasBg).toBe(WHITE);

      // 2) Activity card surfaces are crisp white (#FFFFFF) with bold jet-black titles.
      const cardInfo = await page.evaluate(() => {
        const cards = Array.from(document.querySelectorAll('[data-activity-id]'));
        const cardBgs = cards.map((c) => {
          const card = c.querySelector(':scope > div:nth-of-type(2)') as HTMLElement | null;
          return card ? getComputedStyle(card).backgroundColor : null;
        });
        const firstTitle = document.querySelector('[data-activity-id] h4') as HTMLElement | null;
        return {
          cardBgs,
          titleColor: firstTitle ? getComputedStyle(firstTitle).color : null,
          titleWeight: firstTitle ? getComputedStyle(firstTitle).fontWeight : null,
        };
      });
      expect(cardInfo.cardBgs.length).toBeGreaterThan(0);
      for (const bg of cardInfo.cardBgs) expect(bg).toBe(WHITE);
      expect(cardInfo.titleColor).toBe(INK);
      expect(Number(cardInfo.titleWeight)).toBeGreaterThanOrEqual(700);

      // 3) Zero solid green square buttons on activity cards; MapPin present per stop.
      const greenSquares = await page.evaluate(() => {
        const greens = ['rgb(5, 150, 105)', 'rgb(16, 185, 129)', 'rgb(15, 118, 110)', 'rgb(20, 184, 166)'];
        const cards = Array.from(document.querySelectorAll('[data-activity-id]'));
        let count = 0;
        for (const c of cards) {
          c.querySelectorAll('*').forEach((n) => {
            const bg = getComputedStyle(n as Element).backgroundColor;
            if (greens.includes(bg)) count++;
          });
        }
        return count;
      });
      expect(greenSquares).toBe(0);

      const mapPinButtons = await page.locator('[data-activity-id] a[aria-label*="Google Maps" i]').count();
      expect(mapPinButtons).toBe(ACTIVITIES.length);
      // Each maps link uses the clean MapPin (lucide) icon, not the old external-link block.
      const pinSvgs = await page.locator('[data-activity-id] a[aria-label*="Google Maps" i] svg').count();
      expect(pinSvgs).toBe(ACTIVITIES.length);

      // 4) Day/card actions are proper bordered buttons / button-styled anchors.
      const bordered = await page.evaluate(() => {
        const labels = ['AI Optimize', 'Re-Roll Day', 'View Full Day Route', 'Food Nearby', 'Best Timing'];
        const out: Record<string, boolean> = {};
        for (const label of labels) {
          const el = Array.from(document.querySelectorAll('button, a')).find(
            (n) => (n.textContent || '').trim().includes(label),
          ) as HTMLElement | null;
          if (!el) { out[label] = false; continue; }
          const cs = getComputedStyle(el);
          const hasBorder = parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none';
          out[label] = hasBorder;
        }
        return out;
      });
      for (const [label, ok] of Object.entries(bordered)) {
        expect(ok, `${label} should render as a bordered button`).toBe(true);
      }

      // 5) Zero per-stop rupee (₹) price tags inside activity cards.
      const rupeeInCards = await page.evaluate(() => {
        const cards = Array.from(document.querySelectorAll('[data-activity-id]'));
        return cards.reduce((n, c) => n + ((c.textContent || '').match(/₹/g) || []).length, 0);
      });
      expect(rupeeInCards).toBe(0);

      // 6) Day header shows a "Day Budget Limit" badge (total budget / day count).
      const dayHeaderText = await page.locator('section[id^="day-"] > div').first().innerText();
      expect(dayHeaderText).toContain('Day Budget Limit:');
      // Mock trip budget 150000 minor across 2 days => ₹750 per day.
      expect(dayHeaderText).toContain('₹750');

      // 7) Zero 5-star rating widgets on activity cards.
      const ratingWidgets = await page
        .locator('[data-activity-id] [role="radiogroup"][aria-label^="Rate activity"]')
        .count();
      expect(ratingWidgets).toBe(0);

      // 8) Zero horizontal overflow.
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);

      // 9) Zero console errors (ignore expected network noise from mocked hosts).
      const realErrors = errors.filter(
        (e) => !/Failed to load resource|net::ERR|images\.unsplash\.com|localhost:8000|WebSocket|realtime/i.test(e),
      );
      expect(realErrors).toEqual([]);

      await page.screenshot({ path: `output/playwright/trips-id-light-${vp.name}.png`, fullPage: true });
      void testInfo;
    });

    test('saved meetup point renders in the hero card and persists across reload', async ({ page }) => {
      test.setTimeout(90_000);
      const errors: string[] = [];
      page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
      page.on('pageerror', (err) => errors.push(err.message));

      await openTrip(page);

      // Hero meetup card shows the persisted place name.
      const hero = page.locator('text=Pre-Trip Meetup Point').first();
      await expect(hero).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText('railway station belagavi').first()).toBeVisible({ timeout: 20_000 });

      // Reload → the saved meetup point persists (GET returns the same pin).
      await page.reload({ waitUntil: 'networkidle' });
      await expect(page.locator('main')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText('railway station belagavi').first()).toBeVisible({ timeout: 20_000 });

      // Zero console errors (ignore expected network noise from mocked hosts).
      const realErrors = errors.filter(
        (e) => !/Failed to load resource|net::ERR|images\.unsplash\.com|localhost:8000|WebSocket|realtime/i.test(e),
      );
      expect(realErrors).toEqual([]);
    });
  });
}
import { test, expect, type Page } from '@playwright/test';

// ---------------------------------------------------------------------------
// Verification for the upgraded /trips/[id] SaaS layout.
// Mocks Supabase auth + the trips REST API so the protected page renders
// a full itinerary offline.
// ---------------------------------------------------------------------------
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

async function mockApis(page: Page) {
  await page.route('**/auth/v1/token**', (route) => route.fulfill({ status: 200, json: SESSION }));
  await page.route('**/auth/v1/user**', (route) => route.fulfill({ status: 200, json: USER }));
  await page.route('**/rest/v1/profiles**', (route) => route.fulfill({ status: 200, json: [] }));
  // Itinerary + sub-resources. Scope to the API host + /api/v1 prefix so these
  // do NOT intercept the top-level page navigation to the Next server (:3100).
  const API = `http://localhost:8000/api/v1/trips/${TRIP_ID}`;
  await page.route(API, (route) => route.fulfill({ status: 200, json: TRIP }));
  await page.route(`${API}/itinerary`, (route) => route.fulfill({ status: 200, json: ITINERARY }));
  await page.route(`${API}/activity-votes`, (route) => route.fulfill({ status: 200, json: [] }));
  await page.route(`${API}/applications`, (route) => route.fulfill({ status: 200, json: [] }));
  await page.route(`${API}/live-weather`, (route) => route.fulfill({ status: 200, json: WEATHER }));
}

async function openTrip(page: Page) {
  await mockApis(page);
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.locator('#email').fill('test@example.com');
  await page.locator('#password').fill('secret123');
  await page.locator('input[type="checkbox"]').first().check();
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL('**/dashboard', { timeout: 20_000 });
  await page.goto(`/trips/${TRIP_ID}`, { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Goa Coastal Escape').first()).toBeVisible({ timeout: 20_000 });
}

async function openSidebar(page: Page) {
  const aside = page.locator('aside[aria-label="Trip workspace tools"]');
  // On mobile the sidebar is a drawer opened via the "Trip Tools" toggle.
  if (!(await aside.isVisible())) {
    await page.getByRole('button', { name: 'Trip Tools' }).click();
    await expect(aside).toBeVisible();
  }
  return aside;
}

test.describe('/trips/[id] SaaS layout', () => {
  test('renders zero 5-emoji reaction bars on activity cards', async ({ page }) => {
    await openTrip(page);
    // Old emoji bar buttons carried aria-label "<Label> reaction".
    const reactionButtons = await page.locator('button[aria-label*="reaction" i]').count();
    expect(reactionButtons).toBe(0);
    // The 5 emojis must not appear anywhere in the workspace.
    const bodyText = await page.locator('main').innerText();
    for (const emoji of ['\u{1F44D}', '\u{2764}\u{FE0F}', '\u{1F525}', '\u{1F60D}', '\u{1F389}']) {
      expect(bodyText.includes(emoji)).toBe(false);
    }
  });

  test('sidebar has zero icons and shows 4 accordion classes', async ({ page }) => {
    await openTrip(page);
    const aside = await openSidebar(page);
    await expect(aside).toBeVisible();
    expect(await aside.locator('svg').count()).toBe(0);
    for (const title of ['AI & Live Guides', 'Group & Community', 'Packing & Budget', 'Trip Settings & Exports']) {
      await expect(aside.getByRole('button', { name: title })).toBeVisible();
    }
  });

  test('accordion classes expand and collapse on click', async ({ page }) => {
    await openTrip(page);
    const aside = await openSidebar(page);
    const groupHeader = aside.getByRole('button', { name: 'Group & Community' });
    // Initially collapsed (Class 1 'ai' is the default open one).
    await expect(aside.getByRole('button', { name: 'Private Group Chat' })).toHaveCount(0);
    await groupHeader.click();
    await expect(aside.getByRole('button', { name: 'Private Group Chat' })).toBeVisible();
    // Collapse again.
    await groupHeader.click();
    await expect(aside.getByRole('button', { name: 'Private Group Chat' })).toHaveCount(0);
  });

  test('main workspace is full-width (no max-w-4xl) with no overflow/errors', async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('pageerror', (err) => errors.push(err.message));

    await openTrip(page);

    const mainCls = (await page.locator('main').getAttribute('class')) || '';
    expect(mainCls).not.toContain('max-w-4xl');

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);

    const realErrors = errors.filter(
      (e) => !/Failed to load resource|net::ERR|images\.unsplash\.com|localhost:8000|WebSocket|realtime/i.test(e)
    );
    expect(realErrors).toEqual([]);

    await page.screenshot({ path: `trip-detail-${testInfo.project.name}.png`, fullPage: true });
  });
});
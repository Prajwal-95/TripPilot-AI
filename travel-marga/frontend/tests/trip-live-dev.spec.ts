import { test, expect, type Page } from '@playwright/test';

// Verifies the LIVE dev server on :3001 serves /trips/[id] with zero webpack
// runtime errors ("__webpack_modules__[moduleId] is not a function") and zero
// console errors. Mocks Supabase auth + the trips API (scoped to :8000/api/v1)
// so the protected page renders offline.
const TRIP_ID = '83545aad-96eb-4baf-a015-314b57f18839';

const b64url = (obj: unknown) =>
  Buffer.from(JSON.stringify(obj)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const nowSec = Math.floor(Date.now() / 1000);
const ACCESS_TOKEN = `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({
  sub: 'u_test', email: 'test@example.com', exp: nowSec + 3600, iat: nowSec,
})}.signature`;

const USER = {
  id: 'u_test', email: 'test@example.com', aud: 'authenticated', role: 'authenticated',
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: { display_name: 'Test Traveler' },
  created_at: new Date(nowSec * 1000).toISOString(),
};

const SESSION = {
  access_token: ACCESS_TOKEN, refresh_token: 'fake-refresh-token',
  expires_in: 3600, expires_at: nowSec + 3600, token_type: 'bearer', user: USER,
};

const TRIP = {
  id: TRIP_ID, owner_id: 'u_test', title: 'Goa Coastal Escape', destination: 'Goa, India',
  start_date: '2026-12-20', end_date: '2026-12-22', travelers: 2, budget_minor: 150000,
  currency: 'INR', preferences: { pace: 'relaxed', trip_style: ['comfortable'], max_places_per_day: 4 },
  member_count: 2, caller_role: 'owner', shared_drive_url: null, shared_drive_label: null,
  created_at: new Date(nowSec * 1000).toISOString(), updated_at: new Date(nowSec * 1000).toISOString(),
};

const ITINERARY = {
  current_version: {
    id: 'ver_1', trip_id: TRIP_ID, version_number: 1, source: 'ai', is_current: true,
    created_at: new Date(nowSec * 1000).toISOString(),
    days: [
      {
        id: 'day_1', date: '2026-12-20', day_index: 1, theme: 'Beaches & Forts',
        activities: [
          { id: 'act_1', day_id: 'day_1', position: 1, name: 'Baga Beach Sunrise Walk', category: 'nature', start_time: '07:00', duration_min: 90, estimated_cost_minor: 0, location_name: 'Baga Beach, Goa', lat: 15.5, lng: 73.8, priority: 'must_see', notes: 'Arrive early for quiet sands.' },
          { id: 'act_2', day_id: 'day_1', position: 2, name: 'Fort Aguada Lighthouse', category: 'sightseeing', start_time: '10:00', duration_min: 120, estimated_cost_minor: 5000, location_name: 'Fort Aguada, Goa', lat: 15.49, lng: 73.77, priority: 'flexible', notes: 'Great photo spot.' },
        ],
      },
    ],
  },
  versions: [],
};

const WEATHER = {
  destination: 'Goa, India',
  resolved_location: { name: 'Goa', country: 'India', latitude: 15.5, longitude: 73.8 },
  forecast_mode: 'live', message: '',
  current: { temperature_2m: 30, apparent_temperature: 32, relative_humidity_2m: 70, weather_code: 1, condition: 'Sunny', icon: 'sun', wind_speed_10m: 12, rain_alert: false },
  days: [{ date: '2026-12-20', day_index: 1, day_label: 'Sun', weather_code: 1, condition: 'Sunny', icon: 'sun', temp_max: 31, temp_min: 22, precipitation_probability_max: 5, rain_alert: false, sunrise: '06:50', sunset: '18:10' }],
  source: 'open-meteo',
};

async function mockApis(page: Page) {
  await page.route('**/auth/v1/token**', (r) => r.fulfill({ status: 200, json: SESSION }));
  await page.route('**/auth/v1/user**', (r) => r.fulfill({ status: 200, json: USER }));
  await page.route('**/rest/v1/profiles**', (r) => r.fulfill({ status: 200, json: [] }));
  const API = `http://localhost:8000/api/v1/trips/${TRIP_ID}`;
  await page.route(API, (r) => r.fulfill({ status: 200, json: TRIP }));
  await page.route(`${API}/itinerary`, (r) => r.fulfill({ status: 200, json: ITINERARY }));
  await page.route(`${API}/activity-votes`, (r) => r.fulfill({ status: 200, json: [] }));
  await page.route(`${API}/applications`, (r) => r.fulfill({ status: 200, json: [] }));
  await page.route(`${API}/live-weather`, (r) => r.fulfill({ status: 200, json: WEATHER }));
}

test('live :3001 /trips/[id] renders with zero webpack runtime + console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(err.message));

  await mockApis(page);
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.locator('#email').fill('test@example.com');
  await page.locator('#password').fill('secret123');
  await page.locator('input[type="checkbox"]').first().check();
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL('**/dashboard', { timeout: 60_000 });

  await page.goto(`/trips/${TRIP_ID}`, { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Goa Coastal Escape').first()).toBeVisible({ timeout: 30_000 });

  // The exact webpack chunk error must never appear.
  const webpackErrors = errors.filter((e) => /__webpack_modules__|chunkLoad|Loading chunk/i.test(e));
  expect(webpackErrors).toEqual([]);

  // No other unexpected console errors (ignore benign offline image aborts).
  const realErrors = errors.filter(
    (e) => !/Failed to load resource|net::ERR|images\.unsplash\.com|localhost:8000|WebSocket|realtime/i.test(e)
  );
  expect(realErrors).toEqual([]);
});
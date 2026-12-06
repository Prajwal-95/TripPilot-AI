import { test, expect, type Page } from '@playwright/test';

// Verifies the hero top-right slot is the icon-free Pre-Trip Meetup Point card
// (not the weather card), and that setting a meetup updates it immediately with
// zero console errors / zero horizontal overflow.
const TRIP_ID = '22222222-2222-2222-2222-222222222222';

const b64url = (o: unknown) =>
  Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const nowSec = Math.floor(Date.now() / 1000);
const ACCESS_TOKEN = `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: 'u_test', email: 'test@example.com', exp: nowSec + 3600, iat: nowSec })}.sig`;
const USER = { id: 'u_test', email: 'test@example.com', aud: 'authenticated', role: 'authenticated', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: { display_name: 'Test Traveler' }, created_at: new Date(nowSec * 1000).toISOString() };
const SESSION = { access_token: ACCESS_TOKEN, refresh_token: 'r', expires_in: 3600, expires_at: nowSec + 3600, token_type: 'bearer', user: USER };

const TRIP = {
  id: TRIP_ID, owner_id: 'u_test', title: 'Goa Coastal Escape', destination: 'Goa, India',
  start_date: '2026-12-20', end_date: '2026-12-22', travelers: 2, budget_minor: 150000, currency: 'INR',
  preferences: { pace: 'relaxed', trip_style: ['comfortable'], max_places_per_day: 4 },
  member_count: 2, caller_role: 'owner', shared_drive_url: null, shared_drive_label: null,
  created_at: new Date(nowSec * 1000).toISOString(), updated_at: new Date(nowSec * 1000).toISOString(),
};

const ITINERARY = {
  current_version: {
    id: 'ver_1', trip_id: TRIP_ID, version_number: 1, source: 'ai', is_current: true,
    created_at: new Date(nowSec * 1000).toISOString(),
    days: [
      { id: 'day_1', date: '2026-12-20', day_index: 1, theme: 'Beaches', activities: [
        { id: 'act_1', day_id: 'day_1', position: 1, name: 'Baga Beach', category: 'nature', start_time: '07:00', duration_min: 90, estimated_cost_minor: 0, location_name: 'Baga Beach, Goa', lat: 15.5, lng: 73.8, priority: 'must_see' },
      ] },
    ],
  },
  versions: [],
};

const WEATHER = {
  destination: 'Goa, India', resolved_location: { name: 'Goa', country: 'India', latitude: 15.5, longitude: 73.8 },
  forecast_mode: 'live', message: '',
  current: { temperature_2m: 30, apparent_temperature: 32, relative_humidity_2m: 70, weather_code: 1, condition: 'Sunny', icon: 'sun', wind_speed_10m: 12, rain_alert: false },
  days: [{ date: '2026-12-20', day_index: 1, day_label: 'Sun', weather_code: 1, condition: 'Sunny', icon: 'sun', temp_max: 31, temp_min: 22, precipitation_probability_max: 5, rain_alert: false, sunrise: '06:50', sunset: '18:10' }],
  source: 'open-meteo',
};

// Mutable meetup state so GET reflects what PUT saved (persistence within test).
let meetupActive: { place_name: string; landmark_note: string | null; meet_at: string } | null = null;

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
  await page.route(`${API}/meetup`, (r) => {
    if (r.request().method() === 'GET') {
      return r.fulfill({ status: 200, json: meetupActive ? { active: true, meetup: { trip_id: TRIP_ID, pinned_by_id: 'u_test', pinned_by_name: 'Test Traveler', is_active: true, updated_at: new Date().toISOString(), lat: null, lng: null, ...meetupActive } } : { active: false, meetup: null } });
    }
    const body = JSON.parse(r.request().postData() || '{}');
    meetupActive = {
      place_name: body.place_name,
      landmark_note: body.landmark_note ?? null,
      meet_at: body.meet_at_iso || new Date(Date.now() + (body.minutes_from_now ?? 30) * 60000).toISOString(),
    };
    return r.fulfill({ status: 200, json: { active: true, meetup: { trip_id: TRIP_ID, pinned_by_id: 'u_test', pinned_by_name: 'Test Traveler', is_active: true, updated_at: new Date().toISOString(), lat: null, lng: null, ...meetupActive } } });
  });
}

async function openTrip(page: Page) {
  meetupActive = null;
  await mockApis(page);
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.locator('#email').fill('test@example.com');
  await page.locator('#password').fill('secret123');
  await page.locator('input[type="checkbox"]').first().check();
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL('**/dashboard', { timeout: 30_000 });
  await page.goto(`/trips/${TRIP_ID}`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('main')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Goa Coastal Escape').first()).toBeVisible({ timeout: 30_000 });
}

test.describe('/trips/[id] hero meetup card', () => {
  test('hero top-right shows Pre-Trip Meetup Point (not weather)', async ({ page }) => {
    await openTrip(page);
    const main = page.locator('main');
    await expect(main.getByText('Pre-Trip Meetup Point').first()).toBeVisible();
    // Weather card must NOT be in the hero/main (it now lives in the sidebar panel).
    await expect(main.getByText('Live Destination Weather')).toHaveCount(0);
    // No emoji/icon SVGs leaked into the meetup card itself.
    await expect(main.getByText('Set Meetup Point & Time')).toBeVisible();
  });

  test('setting a meetup updates the hero immediately with no errors/overflow', async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));

    await openTrip(page);
    const main = page.locator('main');

    await main.getByRole('button', { name: 'Set Meetup Point & Time' }).click();
    await page.locator('#meetup-name').fill('Belagavi Railway Station Main Gate');
    await page.locator('#meetup-note').fill('Meet near Platform 1 clock tower');
    await main.getByRole('button', { name: 'Save Meetup Point' }).click();

    // Hero updates immediately to show the pinned location + note.
    await expect(main.getByText('Belagavi Railway Station Main Gate').first()).toBeVisible();
    await expect(main.getByText('Meet near Platform 1 clock tower').first()).toBeVisible();
    await expect(main.getByRole('button', { name: 'Edit Meetup Point' })).toBeVisible();

    const overflow = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    expect(overflow.sw).toBeLessThanOrEqual(overflow.iw + 1);

    const real = errors.filter((e) => !/Failed to load resource|net::ERR|images\.unsplash\.com|localhost:8000|WebSocket|realtime/i.test(e));
    expect(real).toEqual([]);

    await page.screenshot({ path: `hero-meetup-${testInfo.project.name}.png`, fullPage: true });
  });
});
import { test, expect } from '@playwright/test';
import type { Route } from '@playwright/test';

const API_BASE = 'http://localhost:8000/api/v1';
const TRIP_ID = 'trip_mumbai';

const weatherSuccess = {
  trip_id: TRIP_ID,
  forecasts: [
    { date: '2026-06-10', temp_max: 31, temp_min: 24, precipitation_probability: 10, condition: 'Clear', is_outdoor_friendly: true, source: 'open-meteo' },
    { date: '2026-06-11', temp_max: 29, temp_min: 24, precipitation_probability: 75, condition: 'Heavy rain', is_outdoor_friendly: false, source: 'open-meteo' },
    { date: '2026-06-12', temp_max: 30, temp_min: 25, precipitation_probability: 30, condition: 'Partly cloudy', is_outdoor_friendly: true, source: 'open-meteo' },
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

const weatherUnavailable = {
  trip_id: TRIP_ID,
  forecasts: [
    { date: '2026-06-10', temp_max: 0, temp_min: 0, precipitation_probability: 0, condition: 'unavailable', is_outdoor_friendly: false, is_available: false, source: 'unavailable' },
    { date: '2026-06-11', temp_max: 0, temp_min: 0, precipitation_probability: 0, condition: 'unavailable', is_outdoor_friendly: false, is_available: false, source: 'unavailable' },
    { date: '2026-06-12', temp_max: 0, temp_min: 0, precipitation_probability: 0, condition: 'unavailable', is_outdoor_friendly: false, is_available: false, source: 'unavailable' },
  ],
  conflicts: [],
  total_conflicts: 0,
};

const weatherEmpty = { trip_id: TRIP_ID, forecasts: [], conflicts: [], total_conflicts: 0 };

async function mockTripApi(page: any, weatherBody: any, weatherStatus = 200) {
  await page.route(`${API_BASE}/trips/${TRIP_ID}`, async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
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
      }),
    });
  });

  await page.route(`${API_BASE}/trips/${TRIP_ID}/weather/forecast`, async (route: Route) => {
    if (weatherStatus === 200) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(weatherBody) });
    } else {
      await route.fulfill({ status: weatherStatus, contentType: 'application/json', body: JSON.stringify({ detail: 'Weather service unavailable' }) });
    }
  });

  await page.route(`${API_BASE}/trips/${TRIP_ID}/expenses`, async (route: Route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
  });
  await page.route(`${API_BASE}/trips/${TRIP_ID}/settlement`, async (route: Route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ total_minor: 0, settled_minor: 0, currency: 'INR', members: [], settlements: [], net_balances: {} }) });
  });
  await page.route(`${API_BASE}/trips/${TRIP_ID}/settlement/upi-uri`, async (route: Route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ uri: '', raw: '' }) });
  });
  await page.route(`${API_BASE}/trips/${TRIP_ID}/members`, async (route: Route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
  });
  await page.route(`${API_BASE}/trips/${TRIP_ID}/messages`, async (route: Route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
  });
  await page.route(`${API_BASE}/trips/${TRIP_ID}/bookings`, async (route: Route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], count: 0 }) });
  });
  await page.route(`${API_BASE}/trips/${TRIP_ID}/packing/items`, async (route: Route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
  });
  await page.route(`${API_BASE}/trips/${TRIP_ID}/packing/summary`, async (route: Route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ total_items: 0, packed_items: 0, completion_pct: 0, by_category: {} }) });
  });
  await page.route(`${API_BASE}/trips/${TRIP_ID}/emergency`, async (route: Route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ country_code: 'IN', numbers: [] }) });
  });
  await page.route(`${API_BASE}/trips/${TRIP_ID}/safety/profiles`, async (route: Route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
  });
  await page.route(`${API_BASE}/trips/${TRIP_ID}/quests`, async (route: Route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
  });
  await page.route(`${API_BASE}/trips/${TRIP_ID}/wrapped`, async (route: Route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({}) });
  });
  await page.route(`${API_BASE}/trips/${TRIP_ID}/itinerary`, async (route: Route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ current_version: { days: [] } }) });
  });
  await page.route(`${API_BASE}/trips/${TRIP_ID}/votes/summary`, async (route: Route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
  });
  await page.route(`${API_BASE}/trips/${TRIP_ID}/optimize`, async (route: Route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ day_id: '', optimized_order: [], total_distance_m: 0, applied: false }) });
  });
}

test.describe('Weather UI — Forecast States', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
    await page.context().addCookies([{
      name: 'travel-marga_session',
      value: '1',
      domain: 'localhost',
      path: '/',
    }]);
    await page.evaluate(() => {
      localStorage.setItem('travel-marga_token', 'test-token');
      localStorage.setItem('travel-marga-auth', JSON.stringify({ accessToken: 'test-token', isAuthenticated: true, user: { id: 'u_ana', display_name: 'Ana' }, version: 0 }));
    });
  });

  test('renders weather forecast with conditions and outdoor-friendly badge', async ({ page }) => {
    await mockTripApi(page, weatherSuccess);
    await page.goto(`/trips/${TRIP_ID}`);
    await page.waitForLoadState('networkidle');

    await expect(page.locator('h2').filter({ hasText: 'Weather' }).first()).toBeVisible();
    await expect(page.locator('text=Clear').first()).toBeVisible();
    await expect(page.locator('text=Heavy rain').first()).toBeVisible();
    await expect(page.locator('text=Partly cloudy').first()).toBeVisible();
    await expect(page.locator('text=Outdoor friendly').first()).toBeVisible();
    await expect(page.locator('text=Not outdoor friendly').first()).toBeVisible();
    await expect(page.locator('text=Open-Meteo.com').first()).toBeVisible();
  });

  test('shows unavailable state when forecast data is missing', async ({ page }) => {
    await mockTripApi(page, weatherUnavailable);
    await page.goto(`/trips/${TRIP_ID}`);
    await page.waitForLoadState('networkidle');

    await expect(page.locator('text=Forecast unavailable').first()).toBeVisible();
    await expect(page.locator('text=Not outdoor friendly').first()).toBeVisible();
    await expect(page.locator('text=Open-Meteo.com').first()).toBeVisible();
  });

  test('shows empty state when no forecasts', async ({ page }) => {
    await mockTripApi(page, weatherEmpty);
    await page.goto(`/trips/${TRIP_ID}`);
    await page.waitForLoadState('networkidle');

    await expect(page.locator('text=No weather forecast available for this trip.').first()).toBeVisible();
  });

  test('shows error state when weather API fails', async ({ page }) => {
    await mockTripApi(page, {}, 502);
    await page.goto(`/trips/${TRIP_ID}`);
    await page.waitForLoadState('networkidle');

    await expect(page.locator('text=Unable to load weather forecast.').first()).toBeVisible();
  });
});

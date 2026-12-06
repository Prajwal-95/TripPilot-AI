import { test, expect, type Page } from '@playwright/test';

// Verifies /trips/new compiles and renders cleanly against the live dev
// server on :3001 with no webpack runtime errors and no favicon 404.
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

async function mockSupabase(page: Page) {
  await page.route('**/auth/v1/token**', (route) => route.fulfill({ status: 200, json: SESSION }));
  await page.route('**/auth/v1/user**', (route) => route.fulfill({ status: 200, json: USER }));
  await page.route('**/rest/v1/profiles**', (route) => route.fulfill({ status: 200, json: [] }));
  await page.route('**/rest/v1/trip_members**', (route) => route.fulfill({ status: 200, json: [] }));
  await page.route('**/rest/v1/trips**', (route) => route.fulfill({ status: 200, json: [] }));
}

test('/trips/new renders with zero runtime + zero 404 errors', async ({ page }) => {
  const errors: string[] = [];
  const failedRequests: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('response', (res) => {
    if (res.status() === 404) failedRequests.push(`${res.status()} ${res.url()}`);
  });

  await mockSupabase(page);
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.locator('#email').fill('test@example.com');
  await page.locator('#password').fill('secret123');
  await page.locator('input[type="checkbox"]').first().check();
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL('**/dashboard', { timeout: 20_000 });

  await page.goto('/trips/new', { waitUntil: 'networkidle' });
  await expect(page.locator('#trip-form')).toBeVisible({ timeout: 20_000 });

  // No webpack runtime chunk errors.
  const runtimeErrors = errors.filter((e) => /webpack_modules__|chunkLoad|Loading chunk/i.test(e));
  expect(runtimeErrors).toEqual([]);

  // No favicon (or any) 404s.
  const favicon404 = failedRequests.filter((u) => /favicon\.ico/i.test(u));
  expect(favicon404).toEqual([]);

  // No other unexpected console errors (ignore benign offline image aborts).
  const realErrors = errors.filter(
    (e) => !/Failed to load resource|net::ERR|images\.unsplash\.com|localhost:8000/i.test(e)
  );
  expect(realErrors).toEqual([]);
  expect(failedRequests).toEqual([]);

  await page.screenshot({ path: 'trips-new-verify.png', fullPage: true });
});
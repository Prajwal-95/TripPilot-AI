import { test, expect, type Page } from '@playwright/test';

// ---------------------------------------------------------------------------
// Mock Supabase (auth + REST) and the community invites API so the post-login
// experience is testable offline.
// ---------------------------------------------------------------------------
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

// A real user-published trip invite returned by GET /community/invites.
const LIVE_INVITE = {
  id: 'inv_live_1',
  trip_id: 'trip_live_1',
  owner_id: 'u_host',
  owner_name: 'Priya Nair',
  title: 'Sunset Kayaking in Goa',
  destination: 'Goa, India',
  start_date: '2026-12-20',
  end_date: '2026-12-22',
  travelers: 6,
  budget_minor: 1500000,
  currency: 'INR',
  group_preference: 'both',
  custom_message: 'Come paddle with us!',
  created_at: new Date(nowSec * 1000).toISOString(),
};

async function mockSupabase(page: Page) {
  await page.route('**/auth/v1/token**', (route) => route.fulfill({ status: 200, json: SESSION }));
  await page.route('**/auth/v1/user**', (route) => route.fulfill({ status: 200, json: USER }));
  await page.route('**/rest/v1/profiles**', (route) => route.fulfill({ status: 200, json: [] }));
  await page.route('**/rest/v1/trip_members**', (route) => route.fulfill({ status: 200, json: [] }));
  await page.route('**/rest/v1/trips**', (route) => route.fulfill({ status: 200, json: [] }));
  // Real user-published community trip invites.
  await page.route('**/community/invites**', (route) =>
    route.fulfill({ status: 200, json: [LIVE_INVITE] })
  );
}

async function signIn(page: Page) {
  await mockSupabase(page);
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.locator('#email').fill('test@example.com');
  await page.locator('#password').fill('secret123');
  await page.locator('input[type="checkbox"]').first().check();
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL('**/dashboard', { timeout: 20_000 });
  await expect(page.locator('h1').first()).toContainText('Explore & Upcoming Trips');
}

test.describe('Post-login landing experience', () => {
  test('signing in lands on /dashboard (NOT /trips/new)', async ({ page }) => {
    await signIn(page);
    expect(page.url()).toContain('/dashboard');
    expect(page.url()).not.toContain('/trips/new');
  });

  test('green + Create Trip button is visible and navigates to /trips/new', async ({ page }, testInfo) => {
    await signIn(page);

    // Hero action-bar Create Trip button is visible on both desktop and mobile.
    const heroCreate = page.getByRole('button', { name: 'Create Trip' }).first();
    await expect(heroCreate).toBeVisible();
    await expect(heroCreate).toHaveClass(/bg-emerald-600/);

    // On desktop the navbar also exposes a top-right green Create Trip link.
    if (testInfo.project.name === 'desktop') {
      const navCreate = page.getByRole('link', { name: 'Create Trip' }).first();
      await expect(navCreate).toBeVisible();
      await expect(navCreate).toHaveClass(/bg-emerald-600/);
    }

    await heroCreate.click();
    await page.waitForURL('**/trips/new', { timeout: 20_000 });
    expect(page.url()).toContain('/trips/new');
  });

  test('real user-published trips render first with LIVE badge + host', async ({ page }) => {
    await signIn(page);

    // The live trip is the very first card in the grid.
    const firstTitle = page.locator('article h3').first();
    await expect(firstTitle).toHaveText('Sunset Kayaking in Goa');
    await expect(page.getByText('LIVE COMMUNITY TRIP').first()).toBeVisible();
    await expect(page.getByText('Priya Nair').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /View \/ Request to Join/ }).first()).toBeVisible();
  });

  test('demo template cards show DEMO TEMPLATE + helper note + working clone prefill', async ({ page }) => {
    await signIn(page);

    // Six built-in starter cards are clearly labelled demo templates.
    await expect(page.getByText('DEMO TEMPLATE')).toHaveCount(6);
    await expect(page.getByText(/Sample trip template — click Clone & Customize/).first()).toBeVisible();

    // Clone & Customize deep-links into /trips/new pre-filled.
    await page.getByRole('button', { name: /Clone & Customize/ }).first().click();
    await page.waitForURL('**/trips/new**', { timeout: 20_000 });
    expect(page.url()).toContain('destination=');
    expect(page.url()).toContain('budget=');
    expect(page.url()).toContain('days=');
  });

  test('hero search filters the grid live (live trip + demo templates)', async ({ page }) => {
    await signIn(page);

    const search = page.getByRole('searchbox', { name: /Search trips/ });
    await search.fill('Ladakh');
    await expect(page.getByText('Ladakh High-Pass Expedition').first()).toBeVisible();
    await expect(page.getByText('Goa Coastal Escape').first()).toHaveCount(0);
    await expect(page.getByText('Sunset Kayaking in Goa').first()).toHaveCount(0);

    // Category pill filter narrows results.
    await search.fill('');
    await page.getByRole('button', { name: 'Ladies Only', exact: true }).click();
    await expect(page.getByText('Manali & Kasol Himalayan Trail').first()).toBeVisible();
    await expect(page.getByText('Goa Coastal Escape').first()).toHaveCount(0);
  });

  test('no horizontal overflow and zero console errors', async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    await signIn(page);

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);

    // Ignore benign network image aborts from the mocked/offline environment.
    const realErrors = errors.filter(
      (e) => !/Failed to load resource|net::ERR|images\.unsplash\.com|localhost:8000/i.test(e)
    );
    expect(realErrors).toEqual([]);
    await page.screenshot({ path: `postlogin-${testInfo.project.name}.png`, fullPage: true });
  });
});
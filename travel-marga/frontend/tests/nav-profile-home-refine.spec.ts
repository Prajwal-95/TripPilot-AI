import { test, expect, type Page } from '@playwright/test';

// Verification for the navbar / profile / Home refinements.
// Runs against the live dev server on :3001, on Desktop (1440x900) and Mobile (375x812).
test.use({ baseURL: 'http://localhost:3001', serviceWorkers: 'block' });

const b64url = (obj: unknown) =>
  Buffer.from(JSON.stringify(obj)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');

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

const PROFILE = {
  user_id: 'u_test',
  display_name: 'Test Traveler',
  avatar_url: null,
  bio: 'Hello world',
  home_city: 'Bengaluru, India',
  gender: 'prefer_not_to_say',
  travel_styles: ['Foodie'],
  languages: ['English'],
  emergency_contact_name: null,
  emergency_contact_phone: null,
  trust_badges: { email_verified: true, phone_verified: false, id_verified: false },
  completed_trips_count: 0,
  hosted_trips_count: 0,
};

async function mockApis(page: Page) {
  await page.route('**/auth/v1/token**', (route) => route.fulfill({ status: 200, json: SESSION }));
  await page.route('**/auth/v1/user**', (route) => route.fulfill({ status: 200, json: USER }));
  await page.route('**/rest/v1/**', (route) => route.fulfill({ status: 200, json: [] }));
  await page.route('**/api/v1/profiles/me**', (route) => route.fulfill({ status: 200, json: PROFILE }));
  await page.route('**/api/v1/community/messages**', (route) => route.fulfill({ status: 200, json: [] }));
  await page.route('**/api/v1/community/invites**', (route) => route.fulfill({ status: 200, json: [] }));
  await page.route('**/api/v1/trips?**', (route) =>
    route.fulfill({ status: 200, json: { items: [], total: 0, page: 1, per_page: 50 } })
  );
  await page.route('**/api/v1/trips', (route) =>
    route.fulfill({ status: 200, json: { items: [], total: 0, page: 1, per_page: 50 } })
  );
}

async function signIn(page: Page) {
  await mockApis(page);
  await page.goto('/login?from=logout', { waitUntil: 'domcontentloaded' });
  await page.locator('#email').waitFor({ state: 'visible', timeout: 20_000 });

  const hasAuthCookie = async () =>
    (await page.context().cookies()).some((c) => c.name.startsWith('sb-') && c.name.endsWith('-auth-token'));

  for (let attempt = 0; attempt < 4 && !(await hasAuthCookie()); attempt++) {
    await page.locator('#email').fill('test@example.com');
    await page.locator('#password').fill('secret123');
    const remember = page.locator('input[type="checkbox"]').first();
    if (await remember.isVisible().catch(() => false)) await remember.check().catch(() => {});
    await page.locator('button[type="submit"]').first().click();
    for (let i = 0; i < 40 && !(await hasAuthCookie()); i++) {
      await page.waitForTimeout(250);
    }
  }

  await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('h1').first()).toContainText('Explore & Upcoming Trips', { timeout: 30_000 });
}

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

function realErrors(errors: string[]): string[] {
  return errors.filter(
    (e) => !/Failed to load resource|net::ERR|images\.unsplash\.com|localhost:8000|favicon/i.test(e)
  );
}

async function expectNoOverflow(page: Page) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
}

test.describe('Desktop (1440x900)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('Navbar order: Home first, Contact last, no redundant controls', async ({ page }) => {
    await signIn(page);

    const nav = page.locator('nav').first();
    const labels = (
      await nav
        .getByRole('link')
        .evaluateAll((els) => els.map((e) => (e.textContent || '').trim()).filter(Boolean))
    ).filter((l) => l !== 'TravelMarga');
    expect(labels).toEqual(['Home', 'About Us', 'World Chat', 'Profile', 'Settings', 'Contact']);

    await expect(nav.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('href', '/dashboard');
    await expect(nav.getByRole('button', { name: /sign out/i })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: /create trip/i })).toHaveCount(0);
    await expect(nav.getByRole('button', { name: /switch to (dark|light) mode/i })).toHaveCount(0);
  });

  test('/profile has Dark Mode toggle alongside Sign Out', async ({ page }) => {
    const errors = collectErrors(page);
    await signIn(page);
    await page.goto('/profile', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'My Profile' })).toBeVisible();

    const themeBtn = page.getByRole('button', { name: /switch to (dark|light) mode/i });
    await expect(themeBtn).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign Out', exact: true })).toBeVisible();

    const before = await page.evaluate(() => document.documentElement.classList.contains('dark'));
    await themeBtn.click();
    await page.waitForTimeout(200);
    const after = await page.evaluate(() => document.documentElement.classList.contains('dark'));
    expect(after).toBe(!before);

    await expectNoOverflow(page);
    expect(realErrors(errors)).toEqual([]);
  });

  test('Home: centered Create Trip + World Chat quick access, no overflow/errors', async ({ page }) => {
    const errors = collectErrors(page);
    await signIn(page);

    const create = page.getByRole('button', { name: /create trip/i }).first();
    await expect(create).toBeVisible();
    await expect(create).toHaveClass(/bg-emerald-600/);

    const worldChatPill = page.getByRole('button', { name: /world chat.*live traveler lounge/i }).first();
    await expect(worldChatPill).toBeVisible();

    // Floating dock is present on xl+ (1440 wide).
    const dock = page.getByRole('button', { name: /open world chat/i });
    await expect(dock).toBeVisible();

    await expectNoOverflow(page);
    expect(realErrors(errors)).toEqual([]);
  });
});

test.describe('Mobile (375x812)', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('Mobile drawer order: Home first, Contact last, no redundant controls', async ({ page }) => {
    await signIn(page);
    await page.getByRole('button', { name: 'Toggle navigation menu' }).click();

    const drawer = page.locator('aside[aria-label="Navigation menu"]');
    const labels = await drawer
      .getByRole('link')
      .evaluateAll((els) => els.map((e) => (e.textContent || '').trim()).filter(Boolean));
    expect(labels).toEqual(['Home', 'About Us', 'World Chat', 'Profile', 'Settings', 'Contact']);

    await expect(drawer.getByRole('button', { name: /sign out/i })).toHaveCount(0);
    await expect(drawer.getByRole('link', { name: /create trip/i })).toHaveCount(0);
    await expect(drawer.getByRole('button', { name: /switch to (dark|light) mode/i })).toHaveCount(0);
  });

  test('/profile Dark Mode toggle works on mobile, no overflow', async ({ page }) => {
    const errors = collectErrors(page);
    await signIn(page);
    await page.goto('/profile', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'My Profile' })).toBeVisible();

    const themeBtn = page.getByRole('button', { name: /switch to (dark|light) mode/i });
    await expect(themeBtn).toBeVisible();
    await themeBtn.click();
    await page.waitForTimeout(200);

    await expectNoOverflow(page);
    expect(realErrors(errors)).toEqual([]);
  });

  test('Home mobile: centered Create Trip + World Chat pill, no overflow/errors', async ({ page }) => {
    const errors = collectErrors(page);
    await signIn(page);

    const create = page.getByRole('button', { name: /create trip/i }).first();
    await expect(create).toBeVisible();
    await expect(create).toHaveClass(/bg-emerald-600/);

    // The floating dock is hidden below xl; the header pill remains.
    const worldChatPill = page.getByRole('button', { name: /world chat/i }).first();
    await expect(worldChatPill).toBeVisible();

    await expectNoOverflow(page);
    expect(realErrors(errors)).toEqual([]);
  });
});
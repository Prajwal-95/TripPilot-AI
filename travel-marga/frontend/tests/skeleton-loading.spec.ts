import { test, expect, type Page } from '@playwright/test';

// ---------------------------------------------------------------------------
// Offline mocks: Supabase auth + REST so the whole navigation journey is
// testable without a live backend. Mirrors the pattern in profile-and-pages.spec.ts.
// ---------------------------------------------------------------------------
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

const PROFILE_ME = {
  user_id: 'u_test',
  display_name: 'Test Traveler',
  avatar_url: null,
  bio: 'Hello world',
  home_city: 'Bengaluru, India',
  gender: 'prefer_not_to_say',
  travel_styles: ['Foodie'],
  languages: ['English'],
  trust_badges: { email_verified: true, phone_verified: false, id_verified: false },
};

async function mockApis(page: Page) {
  await page.route('**/auth/v1/token**', (route) => route.fulfill({ status: 200, json: SESSION }));
  await page.route('**/auth/v1/user**', (route) => route.fulfill({ status: 200, json: USER }));
  // Generic Supabase REST → empty lists.
  await page.route('**/rest/v1/**', (route) => route.fulfill({ status: 200, json: [] }));
  // Profile endpoints used by /profile and /settings (both /api/v1/ and raw paths).
  await page.route('**/profiles/me', (route) => route.fulfill({ status: 200, json: PROFILE_ME }));
  // Community + trips endpoints used by /community and /dashboard.
  await page.route('**/api/v1/community/messages**', (route) => route.fulfill({ status: 200, json: [] }));
  await page.route('**/api/v1/community/invites**', (route) => route.fulfill({ status: 200, json: [] }));
  await page.route('**/api/v1/trips**', (route) =>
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

// ---------------------------------------------------------------------------
// Journey: Home → About Us → World Chat → Profile → Settings → Contact →
// Create Trip. On every transition we assert the route-progress bar is
// mounted, a skeleton paints during the client-side transition, the destination
// renders its heading, there is zero horizontal overflow, and zero console errors.
// ---------------------------------------------------------------------------
test('skeleton loading + route progress bar across all page transitions', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await signIn(page);

  const assertHealthy = async () => {
    // Route progress bar: always mounted, brand orange → emerald gradient.
    const bar = page.locator('.route-progress-bar');
    await expect(bar).toHaveCount(1);
    await expect(bar).toHaveClass(/from-\[#FF8832\]/);
    await expect(bar).toHaveClass(/to-\[#059669\]/);

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
    expect(realErrors(errors)).toEqual([]);
  };

  await assertHealthy();

type NavStep = {
  link: string;
  url: string | RegExp;
  heading: string | RegExp;
  // True when the link lives in the navbar (drawer on mobile). False for the footer link.
  navbar: boolean;
};

const steps: NavStep[] = [
    { link: 'About Us', url: '/about', heading: 'About Us', navbar: true },
    { link: 'World Chat', url: '/community', heading: /Global Traveler World Chat/, navbar: true },
    { link: 'Profile', url: '/profile', heading: 'My Profile', navbar: true },
    { link: 'Settings', url: '/settings', heading: 'Settings', navbar: true },
    { link: 'Contact', url: '/contact', heading: 'Contact Us', navbar: true },
    { link: 'Create Trip', url: '/trips/new', heading: 'Plan Your Next Journey', navbar: false },
  ];

  for (const step of steps) {
    // Open the drawer on mobile so the navbar links are reachable.
    if (step.navbar && testInfo.project.name === 'mobile') {
      await page.getByRole('button', { name: 'Toggle navigation menu' }).click();
      const scope = page.locator('aside[aria-label="Navigation menu"]');
      await scope.getByRole('link', { name: step.link, exact: true }).click();
    } else if (step.navbar) {
      // The sticky top navbar (first <nav> in the DOM), not the footer nav.
      await page.locator('nav').first().getByRole('link', { name: step.link, exact: true }).click();
    } else {
      // "+ Create Trip" lives in the SaaS footer on /contact.
      await page.getByRole('link', { name: step.link, exact: true }).click();
    }

    // A skeleton must paint during the client-side transition (never a blank screen).
    await expect(page.locator('[class*="animate-pulse"]').first()).toBeVisible({ timeout: 5000 });

    await expect(page).toHaveURL(step.url, { timeout: 20_000 });
    await expect(page.getByRole('heading', { name: step.heading })).toBeVisible({ timeout: 20_000 });

    await assertHealthy();
  }

  expect(realErrors(errors)).toEqual([]);
});

import { test, expect, type Page } from '@playwright/test';

// ---------------------------------------------------------------------------
// Offline mocks: Supabase auth + REST so the whole journey is testable
// without a live backend. Mirrors skeleton-loading.spec.ts.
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

// Profile is complete EXCEPT avatar_url is null → triggers the profile-completion
// lock banner on /community, exercising the mandatory-profile-security path.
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
  completed_trips_count: 2,
  hosted_trips_count: 1,
};

// A non-friend traveler whose public profile is locked (privacy-first).
const PUBLIC_PROFILE_OTHER = {
  user_id: 'u_other',
  display_name: 'Other Traveler',
  avatar_url: null,
  is_friend: false,
  friendship_status: null,
  friendship_id: null,
  profile_locked: true,
  bio: null,
  home_city: null,
  gender: null,
  travel_styles: null,
  languages: null,
  trust_badges: { email_verified: false, phone_verified: false, id_verified: false },
};

const COMMUNITY_MESSAGES = [
  {
    id: 'm1',
    sender_id: 'u_other',
    sender_name: 'Other Traveler',
    sender_avatar: null,
    sender_avatar_url: null,
    message_type: 'text',
    content: 'Hey there!',
    trip_id: null,
    created_at: new Date(nowSec * 1000).toISOString(),
    updated_at: new Date(nowSec * 1000).toISOString(),
  },
];

async function mockApis(page: Page) {
  await page.route('**/auth/v1/token**', (route) => route.fulfill({ status: 200, json: SESSION }));
  await page.route('**/auth/v1/user**', (route) => route.fulfill({ status: 200, json: USER }));
  await page.route('**/rest/v1/**', (route) => route.fulfill({ status: 200, json: [] }));
  await page.route('**/profiles/me', (route) => route.fulfill({ status: 200, json: PROFILE_ME }));
  // Locked public profile of another traveler (privacy-gated).
  await page.route('**/api/v1/profiles/u_other', (route) =>
    route.fulfill({ status: 200, json: PUBLIC_PROFILE_OTHER })
  );
  // Friends list (empty) so the drawer renders its empty states.
  await page.route('**/api/v1/friends', (route) =>
    route.fulfill({
      status: 200,
      json: { friends: [], incoming_requests: [], outgoing_requests: [] },
    })
  );
  // Community messages — includes one from 'Other Traveler' whose avatar/name
  // open the privacy-gated Traveler Profile & Safety modal.
  await page.route(
    (url) => url.pathname === '/api/v1/community/messages',
    (route) => route.fulfill({ status: 200, json: COMMUNITY_MESSAGES })
  );
  await page.route('**/api/v1/community/invites', (route) => route.fulfill({ status: 200, json: [] }));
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
    (e) => !/Failed to load resource|net::ERR|images\.unsplash\.com|favicon/i.test(e)
  );
}

async function assertHealthy(page: Page, errors: string[], label: string) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  console.log(
    `[${label}] scrollWidth=${overflow.scrollWidth} innerWidth=${overflow.innerWidth}`
  );
  expect(overflow.scrollWidth, `${label}: horizontal overflow`).toBeLessThanOrEqual(overflow.innerWidth + 1);
  expect(realErrors(errors), `${label}: console errors`).toEqual([]);
}

/**
 * Navigate to /community (World Chat). On mobile the navbar links live inside
 * the navigation drawer, so we open it first.
 */
async function goToCommunity(page: Page, testInfo: any) {
  const isMobile = testInfo.project.name === 'mobile';
  if (isMobile) {
    const menu = page.getByRole('button', { name: 'Toggle navigation menu' });
    if (await menu.isVisible()) {
      await menu.click();
      await page.locator('aside[aria-label="Navigation menu"]').waitFor({
        state: 'visible',
        timeout: 5000,
      });
    }
    await page
      .locator('aside[aria-label="Navigation menu"]')
      .getByRole('link', { name: /World Chat/ })
      .first()
      .click();
  } else {
    await page.getByRole('link', { name: /World Chat/ }).first().click();
  }
  await page.waitForURL(/.*\/community/, { timeout: 20_000 });
}

test.describe('Community page — friends, privacy, and profile security', () => {
  test('loads World Chat with lock banner, no console errors, no overflow', async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    const errors = collectErrors(page);
    await signIn(page);

    await goToCommunity(page, testInfo);

    // Profile-completion lock banner should render (avatar_url is null in the mock).
    await expect(
      page.getByText(/Complete Your Profile & Photo for Security/)
    ).toBeVisible({ timeout: 10_000 });

    await assertHealthy(page, errors, `${testInfo.project.name} /community load`);
  });

  test('opens a locked Traveler Profile & Safety modal from a message sender', async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    const errors = collectErrors(page);
    await signIn(page);

    await goToCommunity(page, testInfo);

    // Wait for the mocked message to render so the sender buttons exist.
    await page.getByText('Hey there!').first().waitFor({ state: 'visible', timeout: 10_000 });

    // Click the message sender's name/avatar to open the privacy-gated modal.
    await page
      .getByRole('button', { name: "View Other Traveler's profile" })
      .first()
      .click();
    const modal = page.getByText('Traveler Profile', { exact: true }).first();
    await expect(modal).toBeVisible({ timeout: 10_000 });

    // Locked state: only identity + security notice, no email/phone/home city.
    await expect(page.getByText(/Full profile & direct messaging locked/)).toBeVisible();
    await expect(page.getByText(/Send Friend Request/)).toBeVisible();

    await assertHealthy(page, errors, `${testInfo.project.name} locked profile modal`);

    // Close the modal.
    const closeBtn = page.getByRole('button', { name: /Close profile/ }).first();
    await closeBtn.waitFor({ state: 'visible', timeout: 5000 });
    await closeBtn.dispatchEvent('click');
    await page.waitForTimeout(300);
    await expect(modal).toBeHidden({ timeout: 5000 });

    await assertHealthy(page, errors, `${testInfo.project.name} locked profile modal closed`);
  });

  test('Friends & Requests drawer opens and closes without overflow', async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    const errors = collectErrors(page);
    await signIn(page);
    await goToCommunity(page, testInfo);

    const friendsButton = page.getByRole('button', { name: /Friends/ }).first();
    await expect(friendsButton).toBeVisible();
    await friendsButton.click();

    const drawerHeading = page.getByRole('heading', { name: 'Friends & Requests' });
    await expect(drawerHeading).toBeVisible({ timeout: 5000 });

    await assertHealthy(page, errors, `${testInfo.project.name} friends drawer open`);

    // Close via the explicit close button inside the drawer header. On mobile
    // the drawer is full-width so there is no clickable backdrop area.
    const drawerClose = page.getByRole('button', { name: 'Close' }).first();
    await drawerClose.waitFor({ state: 'visible', timeout: 5000 });
    await drawerClose.dispatchEvent('click');
    await page.waitForTimeout(300);
    await expect(drawerHeading).toBeHidden({ timeout: 5000 });

    await assertHealthy(page, errors, `${testInfo.project.name} friends drawer closed`);
  });

  test('Edit Traveler Profile modal opens and closes without overflow', async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    const errors = collectErrors(page);
    await signIn(page);
    await goToCommunity(page, testInfo);

    const editButton = page.getByRole('button', { name: /Edit Traveler Profile|Profile/ }).first();
    await expect(editButton).toBeVisible();
    await editButton.click();

    const modal = page.getByText('My Traveler Profile').first();
    await expect(modal).toBeVisible({ timeout: 5000 });

    await assertHealthy(page, errors, `${testInfo.project.name} profile modal open`);

    const closeBtn = page.getByRole('button', { name: /Close profile/ }).first();
    await closeBtn.waitFor({ state: 'visible', timeout: 5000 });
    await closeBtn.dispatchEvent('click');
    await page.waitForTimeout(300);
    await expect(modal).toBeHidden({ timeout: 5000 });

    await assertHealthy(page, errors, `${testInfo.project.name} profile modal closed`);
  });
});

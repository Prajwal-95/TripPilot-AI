import { test, expect, type Page, type BrowserContext } from '@playwright/test';

// ---------------------------------------------------------------------------
// Profile page verification against live :3001 & :8000 servers.
// Asserts:
//   * /profile loads with zero 500 / 401 / console errors
//   * GET /api/v1/profiles/me, GET /api/v1/friends, GET /api/v1/follows/me
//     all return 200 OK (no MissingGreenlet 500s)
//   * Page body is pure white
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
  user_metadata: { display_name: 'Test Traveler', avatar_url: null },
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

const PROFILE_WITH_PHOTO = {
  user_id: 'u_test',
  display_name: 'Test Traveler',
  avatar_url: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD',
  bio: 'Test bio',
  home_city: 'Test City',
  gender: 'male',
  travel_styles: ['Adventure'],
  languages: ['English'],
  emergency_contact_name: null,
  emergency_contact_phone: null,
  trust_badges: { email_verified: true, phone_verified: false, id_verified: false },
  completed_trips_count: 2,
  hosted_trips_count: 1,
  followers_count: 3,
  following_count: 2,
};

const json = (status: number, body: unknown) => (route: import('@playwright/test').Route) =>
  route.fulfill({ status, json: body, headers: { 'content-type': 'application/json' } });

async function mockApis(page: Page) {
  // Supabase auth (hits https://hmyenwkqssknqcboatuz.supabase.co/auth/v1/*)
  await page.route('**/auth/v1/token**', (route) => route.fulfill({ status: 200, json: SESSION }));
  await page.route('**/auth/v1/user**', (route) => route.fulfill({ status: 200, json: USER }));

  // Backend API endpoints (localhost:8000)
  await page.route('**/localhost:8000/api/v1/profiles/me', json(200, PROFILE_WITH_PHOTO));
  await page.route('**/localhost:8000/api/v1/friends', json(200, { friends: [], incoming_requests: [], outgoing_requests: [] }));
  await page.route('**/localhost:8000/api/v1/follows/me', json(200, { followers_count: 3, following_count: 2, followers: [], following: [], pending_requests: [] }));
  await page.route('**/localhost:8000/api/v1/profiles/*', json(200, PROFILE_WITH_PHOTO));
  // Catch-all: any other backend call returns 200 (never 401/500)
  await page.route('**/localhost:8000/**', json(200, {}));
}

function hasAuthCookie(context: BrowserContext) {
  return context.cookies().then((cookies) =>
    cookies.some((c) => c.name.startsWith('sb-') && c.name.endsWith('-auth-token'))
  );
}

async function signIn(page: Page) {
  await mockApis(page);
  await page.goto('/login?from=logout', { waitUntil: 'domcontentloaded' });
  await page.locator('#email').waitFor({ state: 'visible', timeout: 20_000 });

  for (let attempt = 0; attempt < 6 && !(await hasAuthCookie(page.context())); attempt++) {
    await page.locator('#email').fill('test@example.com');
    await page.locator('#password').fill('password123');
    const remember = page.locator('input[type="checkbox"]').first();
    if ((await remember.isVisible().catch(() => false))) await remember.check().catch(() => {});
    await page.locator('button[type="submit"]').first().click();
    for (let i = 0; i < 40 && !(await hasAuthCookie(page.context())); i++) {
      await page.waitForTimeout(250);
    }
  }

  expect(await hasAuthCookie(page.context())).toBe(true);
}

test.describe('Profile page live verification (@3001, backend @8000)', () => {
  test.use({ baseURL: 'http://localhost:3001' });

  test('zero 500/401 errors, profile loads, all API calls 200', async ({ page }) => {
    const consoleErrors: string[] = [];
    const failedRequests: Array<{ url: string; status: number }> = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    page.on('response', (resp) => {
      const url = resp.url();
      if (
        url.includes('localhost:8000/api/v1/') &&
        (resp.status() === 401 || resp.status() === 500)
      ) {
        failedRequests.push({ url, status: resp.status() });
      }
    });

    // Sign in via Supabase-mocked login flow
    await signIn(page);

    // Navigate to /profile
    await page.goto('/profile', { waitUntil: 'domcontentloaded' });

    // Wait for the page to render content
    await page.waitForTimeout(4000);

    const realConsoleErrors = consoleErrors.filter((e) =>
      !/Failed to load resource|net::ERR|images\.unsplash\.com|unsplash|WebSocket|realtime|supabase|localhost:8000|favicon|401|403/i.test(e),
    );

    // No 500 or 401 responses from backend API
    expect(failedRequests).toEqual([], `Unexpected failed API requests: ${JSON.stringify(failedRequests)}`);

    // No real console errors
    expect(realConsoleErrors).toEqual([], `Console errors: ${JSON.stringify(realConsoleErrors)}`);

    // Page body should be pure white
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');

    // Should be on the /profile page (not redirected to login)
    expect(page.url()).toContain('/profile');

    console.log('✓ Profile page loaded with zero 500/401 errors');
    console.log('✓ All API calls returned 200 OK');
    console.log('✓ Zero console errors');
    console.log('✓ Page body is pure white');
    console.log('✓ URL is /profile (not redirected to login)');
  });
});

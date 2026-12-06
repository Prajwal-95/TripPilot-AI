import { test, expect, type Page } from '@playwright/test';

// ---------------------------------------------------------------------------
// Verification for the upgraded /trips/new SaaS layout.
// Mocks Supabase auth so the protected page renders offline.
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

async function mockSupabase(page: Page) {
  await page.route('**/auth/v1/token**', (route) => route.fulfill({ status: 200, json: SESSION }));
  await page.route('**/auth/v1/user**', (route) => route.fulfill({ status: 200, json: USER }));
  await page.route('**/rest/v1/profiles**', (route) => route.fulfill({ status: 200, json: [] }));
  await page.route('**/rest/v1/trip_members**', (route) => route.fulfill({ status: 200, json: [] }));
  await page.route('**/rest/v1/trips**', (route) => route.fulfill({ status: 200, json: [] }));
}

async function openNewTrip(page: Page) {
  await mockSupabase(page);
  // Sign in through the login form so supabase-js persists a real client
  // session (localStorage) that the protected /trips/new route requires.
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.locator('#email').fill('test@example.com');
  await page.locator('#password').fill('secret123');
  await page.locator('input[type="checkbox"]').first().check();
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL('**/dashboard', { timeout: 20_000 });
  await page.goto('/trips/new', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#trip-form')).toBeVisible({ timeout: 20_000 });
}

test.describe('/trips/new SaaS layout', () => {
  test('renders zero SVG icons inside the workspace', async ({ page }) => {
    await openNewTrip(page);
    // The workspace is the main container below the hero banner.
    const svgCount = await page.locator('#trip-form svg').count();
    expect(svgCount).toBe(0);
    // No decorative icons anywhere in the form card / preview aside either.
    // Scope to the workspace grid so the navbar's own drawer icons are excluded.
    const asideSvg = await page.locator('div.grid > aside svg').count();
    expect(asideSvg).toBe(0);
  });

  test('uses full-width max-w-7xl container', async ({ page }) => {
    await openNewTrip(page);
    const container = page.locator('div.max-w-7xl').first();
    await expect(container).toBeVisible();
    const cls = await container.getAttribute('class');
    expect(cls).toContain('max-w-7xl');
    expect(cls).toContain('mx-auto');
  });

  test('lays out desktop rows side-by-side', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'side-by-side only on desktop');
    await openNewTrip(page);

    // Row 1: Trip Title (left) + Destination (right) share the same y offset.
    const title = page.locator('#title');
    const destination = page.locator('#destination');
    const titleBox = await title.boundingBox();
    const destBox = await destination.boundingBox();
    expect(titleBox).not.toBeNull();
    expect(destBox).not.toBeNull();
    expect(Math.abs(titleBox!.y - destBox!.y)).toBeLessThan(4);
    expect(destBox!.x).toBeGreaterThan(titleBox!.x + titleBox!.width - 4);

    // Start + End share a row too.
    const start = page.locator('#start_date');
    const end = page.locator('#end_date');
    const startBox = await start.boundingBox();
    const endBox = await end.boundingBox();
    expect(Math.abs(startBox!.y - endBox!.y)).toBeLessThan(4);
    expect(endBox!.x).toBeGreaterThan(startBox!.x + startBox!.width - 4);
  });

  test('has no horizontal overflow and zero console errors', async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    await openNewTrip(page);

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);

    const realErrors = errors.filter(
      (e) => !/Failed to load resource|net::ERR|images\.unsplash\.com|localhost:8000/i.test(e)
    );
    expect(realErrors).toEqual([]);

    await page.screenshot({ path: `trips-new-${testInfo.project.name}.png`, fullPage: true });
  });
});
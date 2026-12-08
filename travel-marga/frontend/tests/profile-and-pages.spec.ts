import { test, expect, type Page } from '@playwright/test';

// ---------------------------------------------------------------------------
// Offline mocks: Supabase auth + REST and the backend profile/community APIs so
// the profile & editorial pages are testable without a live network.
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

// 1x1 transparent PNG.
const PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAAMBAQDJ/pLvAAAAAElFTkSuQmCC';

async function mockApis(page: Page) {
  await page.route('**/auth/v1/token**', (route) => route.fulfill({ status: 200, json: SESSION }));
  await page.route('**/auth/v1/user**', (route) => route.fulfill({ status: 200, json: USER }));
  // Generic Supabase REST → empty lists (profiles/trips/trip_members/etc.).
  await page.route('**/rest/v1/**', (route) => route.fulfill({ status: 200, json: [] }));

  // Stateful avatar store: the backend persists avatar_url in traveler_profiles
  // and returns it on every GET (so it survives navigating away and back).
  let storedAvatar: string | null = PROFILE.avatar_url;
  await page.route('**/api/v1/profiles/me**', async (route) => {
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      if ('avatar_url' in body) {
        storedAvatar = (body.avatar_url as string | null) ?? null;
      }
      return route.fulfill({ status: 200, json: { ...PROFILE, ...body, avatar_url: storedAvatar } });
    }
    return route.fulfill({ status: 200, json: { ...PROFILE, avatar_url: storedAvatar } });
  });

  // Owner-only follows feed (mocked so the /profile stats bar + private modal are testable offline).
  const FOLLOWS = {
    followers_count: 2,
    following_count: 3,
    followers: [
      { user_id: 'f1', display_name: 'Follower One', avatar_url: null, home_city: 'Bengaluru, India', follow_id: 'fo1', status: 'accepted' },
      { user_id: 'f2', display_name: 'Follower Two', avatar_url: null, home_city: 'Goa, India', follow_id: 'fo2', status: 'accepted' },
    ],
    following: [
      { user_id: 'g1', display_name: 'Following One', avatar_url: null, home_city: 'Delhi, India', follow_id: 'fg1', status: 'accepted' },
      { user_id: 'g2', display_name: 'Following Two', avatar_url: null, home_city: 'Mumbai, India', follow_id: 'fg2', status: 'accepted' },
      { user_id: 'g3', display_name: 'Following Three', avatar_url: null, home_city: 'Pune, India', follow_id: 'fg3', status: 'accepted' },
    ],
    pending_requests: [
      { user_id: 'p1', display_name: 'Requester One', avatar_url: null, home_city: 'Chennai, India', follow_id: 'pr1', status: 'pending' },
    ],
  };
  await page.route('**/api/v1/follows/me', (route) =>
    route.fulfill({ status: 200, json: FOLLOWS })
  );

  // Community + trips list endpoints used by /community.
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
  // `?from=logout` skips the login video reveal so the form is immediately usable.
  await page.goto('/login?from=logout', { waitUntil: 'domcontentloaded' });
  await page.locator('#email').waitFor({ state: 'visible', timeout: 20_000 });

  const hasAuthCookie = async () =>
    (await page.context().cookies()).some(
      (c) => c.name.startsWith('sb-') && c.name.endsWith('-auth-token'),
    );

  // The submit click can land before React hydrates (mobile), and @supabase/ssr
  // writes the ``sb-<ref>-auth-token`` cookie asynchronously. Retry the submit
  // until that cookie exists, then navigate deterministically (the middleware
  // only allows protected routes once the cookie is present).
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

test.describe('Navbar — single Profile link, no Create Trip in navbar', () => {
  test('desktop & mobile show exactly one Profile link and no Create Trip in the navbar', async ({ page }, testInfo) => {
    await signIn(page);
    await page.goto('/profile', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'My Profile' })).toBeVisible();

    if (testInfo.project.name === 'mobile') {
      // Open the drawer so the responsive nav links are visible.
      await page.getByRole('button', { name: 'Toggle navigation menu' }).click();
    }

    const profileLinks = page.getByRole('link', { name: 'Profile', exact: true }).filter({ visible: true });
    await expect(profileLinks).toHaveCount(1);

    // "+ Create Trip" now lives only in the Home hero — never in the navbar.
    const navCreateLinks = page
      .locator('nav, aside[aria-label="Navigation menu"]')
      .getByRole('link', { name: 'Create Trip', exact: true })
      .filter({ visible: true });
    await expect(navCreateLinks).toHaveCount(0);

    // No leftover duplicate "Traveler Profile" modal trigger in the navbar.
    await expect(page.getByRole('button', { name: 'Traveler Profile' })).toHaveCount(0);
    // No redundant "Plan New Trip" link.
    await expect(page.getByRole('link', { name: 'Plan New Trip' })).toHaveCount(0);
  });
});

test.describe('/profile — photo upload persists across navigation', () => {
  test('uploaded photo survives /profile → /dashboard → /profile', async ({ page }) => {
    const errors = collectErrors(page);
    await signIn(page);
    await page.goto('/profile', { waitUntil: 'domcontentloaded' });

    await expect(page.getByRole('heading', { name: 'My Profile' })).toBeVisible();
    await expect(page.getByText('Test Traveler').first()).toBeVisible();

    // Upload a photo via the hidden file input.
    await page.locator('#profile-photo-input').setInputFiles({
      name: 'me.png',
      mimeType: 'image/png',
      buffer: Buffer.from(PNG_B64, 'base64'),
    });

    // Crisp green confirmation banner, and the URL never leaves /profile.
    await expect(page.getByText('Profile photo updated!')).toBeVisible({ timeout: 10_000 });
    expect(page.url()).toMatch(/\/profile$/);

    // The avatar is now a persistent data-URI (not an ephemeral blob: URL).
    const avatarImg = page.locator('img[alt="Avatar"]').first();
    await expect(avatarImg).toHaveAttribute('src', /^data:image/, { timeout: 10_000 });

    // Navigate away and come back — the photo must still be displayed.
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
    await page.goto('/profile', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'My Profile' })).toBeVisible();
    await expect(page.locator('img[alt="Avatar"]').first()).toHaveAttribute('src', /^data:image/, {
      timeout: 10_000,
    });

    // Survive a full page reload too (cache + server both hold the avatar).
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'My Profile' })).toBeVisible();
    await expect(page.locator('img[alt="Avatar"]').first()).toHaveAttribute('src', /^data:image/, {
      timeout: 10_000,
    });

    expect(realErrors(errors)).toEqual([]);
  });
});

test.describe('/profile — Instagram-style follow counters + private owner-only modal', () => {
  test('desktop & mobile render Followers & Following counters and open the private modal cleanly', async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await signIn(page);
    await page.goto('/profile', { waitUntil: 'domcontentloaded' });

    await expect(page.getByRole('heading', { name: 'My Profile' })).toBeVisible({ timeout: 15_000 });

    // Instagram-style stats bar counters.
    await expect(page.getByText('2 Followers')).toBeVisible();
    await expect(page.getByText('3 Following')).toBeVisible();
    await expect(page.getByText('1 Requests')).toBeVisible();

    // Open the private modal via the Followers counter.
    await page.getByRole('button', { name: 'View your followers' }).click();
    await expect(page.getByText('Private Followers & Following')).toBeVisible();
    await expect(page.getByText('Private — only visible to you')).toBeVisible();

    // Three tabs with counts.
    await expect(page.getByText('Followers 2')).toBeVisible();
    await expect(page.getByText('Following 3')).toBeVisible();
    await expect(page.getByText('Requests 1')).toBeVisible();

    // Followers tab lists the two followers.
    await expect(page.getByText('Follower One')).toBeVisible();
    await expect(page.getByText('Follower Two')).toBeVisible();

    // Switch to Following tab.
    await page.getByText('Following 3').click();
    await expect(page.getByText('Following One')).toBeVisible();
    await expect(page.getByText('Following Two')).toBeVisible();
    await expect(page.getByText('Following Three')).toBeVisible();

    // Switch to Requests tab: shows the requester with Accept / Decline.
    await page.getByText('Requests 1').click();
    await expect(page.getByText('Requester One')).toBeVisible();
    await expect(page.getByRole('button', { name: /Accept/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Decline/ })).toBeVisible();

    // Close the modal.
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByText('Private Followers & Following')).not.toBeVisible();

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
    expect(realErrors(errors)).toEqual([]);
  });
});

test.describe('World Chat — visible in navbar + opens live global chat', () => {
  test('navbar exposes World Chat and it opens the global chat cleanly', async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await signIn(page);
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });

    if (testInfo.project.name === 'mobile') {
      await page.getByRole('button', { name: 'Toggle navigation menu' }).click();
    }

    // World Chat is visible in the navbar (renamed from Community).
    const worldChat = page.getByRole('link', { name: 'World Chat', exact: true }).filter({ visible: true });
    await expect(worldChat).toHaveCount(1);
    await worldChat.click();

    // Opens the live global chat with the prominent header + composer.
    await expect(page).toHaveURL(/\/community/);
    await expect(page.getByRole('heading', { name: /Global Traveler World Chat/ })).toBeVisible();
    await expect(page.locator('textarea').first()).toBeVisible();

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
    expect(realErrors(errors)).toEqual([]);
  });
});

test.describe('Editorial styling, zero console errors, zero horizontal overflow', () => {
  for (const path of ['/trips/new', '/community', '/profile', '/settings']) {
    test(`${path} renders with no overflow and no console errors`, async ({ page }) => {
      const errors = collectErrors(page);
      await signIn(page);
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      // Give fonts/images a moment to settle.
      await page.waitForTimeout(1200);

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);

      expect(realErrors(errors)).toEqual([]);
    });
  }
});

// ---------------------------------------------------------------------------
// My Trips — real destination-specific photography on SaasTripCard
// ---------------------------------------------------------------------------
const PNG_DATA_URI = `data:image/png;base64,${PNG_B64}`;

const TRIP_BELAGAVI = {
  id: 't_bel',
  owner_id: 'u_test',
  title: 'Belagavi Heritage Trail',
  destination: 'Belagavi',
  start_date: '2026-12-20',
  end_date: '2026-12-23',
  travelers: 4,
  budget_minor: 2_500_000,
  currency: 'INR',
  preferences: {},
  group_preference: 'both',
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
};

const TRIP_CUSTOM = {
  ...TRIP_BELAGAVI,
  id: 't_cus',
  title: 'Testville Escape',
  destination: 'Testville',
};

test.describe('My Trips — real destination photos (Belagavi + custom)', () => {
  test('each SaasTripCard shows a destination-specific photo with naturalWidth > 0', async ({ page }) => {
    const errors = collectErrors(page);
    await signIn(page);

    // Override the Supabase REST mock so My Trips returns two real trips.
    await page.route('**/rest/v1/**', async (route) => {
      const url = route.request().url();
      if (url.includes('trip_members')) {
        if (url.includes('select=trip_id')) {
          return route.fulfill({
            json: [
              { trip_id: 't_bel', role: 'owner' },
              { trip_id: 't_cus', role: 'owner' },
            ],
          });
        }
        return route.fulfill({ status: 200, json: [], headers: { 'content-range': '0-0/2' } });
      }
      if (url.includes('trips')) {
        if (url.includes('select=id')) {
          return route.fulfill({ json: [{ id: 't_bel' }, { id: 't_cus' }] });
        }
        return route.fulfill({ json: [TRIP_BELAGAVI, TRIP_CUSTOM] });
      }
      return route.fulfill({ json: [] });
    });

    // Wikipedia summary + search → a real (data-URI) photo, so the test is
    // deterministic and offline while still exercising the real lookup path.
    await page.route('**/en.wikipedia.org/api/rest_v1/page/summary/**', (route) =>
      route.fulfill({ json: { thumbnail: { source: PNG_DATA_URI } } }),
    );
    await page.route('**/en.wikipedia.org/w/api.php**', (route) =>
      route.fulfill({ json: { query: { pages: { p1: { thumbnail: { source: PNG_DATA_URI } } } } } }),
    );

    // Reload so the dashboard refetches trips through the new mocks.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: /Explore & Upcoming Trips/ })).toBeVisible({
      timeout: 20_000,
    });

    // Switch to the My Trips tab.
    await page.getByRole('button', { name: /^My Trips/ }).click();

    const belImg = page.locator('img[alt="Belagavi"]').first();
    await expect(belImg).toBeVisible({ timeout: 15_000 });
    await expect(belImg).toHaveAttribute('src', /^data:image/, { timeout: 15_000 });
    expect(await belImg.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

    const cusImg = page.locator('img[alt="Testville"]').first();
    await expect(cusImg).toBeVisible({ timeout: 15_000 });
    expect(await cusImg.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

    // No broken images anywhere on the page.
    const broken = await page.evaluate(() =>
      Array.from(document.images)
        .filter((i) => i.complete && i.naturalWidth === 0)
        .map((i) => i.src),
    );
    expect(broken).toEqual([]);

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
    expect(realErrors(errors)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// /trips/new — wide two-column layout, live summary, unclipped header
// ---------------------------------------------------------------------------
test.describe('/trips/new — wide two-column layout + live summary', () => {
  async function mockWikiForPreview(page: Page) {
    await page.route('**/en.wikipedia.org/api/rest_v1/page/summary/**', (route) =>
      route.fulfill({ json: { thumbnail: { source: PNG_DATA_URI } } }),
    );
    await page.route('**/en.wikipedia.org/w/api.php**', (route) =>
      route.fulfill({ json: { query: { pages: { p1: { thumbnail: { source: PNG_DATA_URI } } } } } }),
    );
  }

  test('side-by-side (desktop) / stacked (mobile), live summary, unclipped header, no overflow', async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await signIn(page);
    await mockWikiForPreview(page);
    await page.goto('/trips/new', { waitUntil: 'domcontentloaded' });

    // Header fully visible below the sticky navbar (zero clipping).
    const h1 = page.getByRole('heading', { name: 'Plan Your Next Journey' });
    await expect(h1).toBeVisible();
    const hb = await h1.boundingBox();
    expect(hb).not.toBeNull();
    expect(hb!.y).toBeGreaterThanOrEqual(56); // below the 64px navbar
    expect(hb!.y + hb!.height).toBeLessThanOrEqual(900);

    // Title + Destination: side-by-side on desktop, stacked on mobile.
    const titleBox = await page.locator('#title').boundingBox();
    const destBox = await page.locator('#destination').boundingBox();
    expect(titleBox).not.toBeNull();
    expect(destBox).not.toBeNull();
    if (testInfo.project.name === 'mobile') {
      expect(destBox!.y).toBeGreaterThan(titleBox!.y);
    } else {
      expect(Math.abs(titleBox!.y - destBox!.y)).toBeLessThan(8);
      expect(destBox!.x).toBeGreaterThan(titleBox!.x);
    }

    // Live summary card is present and updates as the destination is typed.
    await expect(page.getByText('Live Trip Preview')).toBeVisible();
    await expect(page.getByText('What the AI builds')).toBeVisible();
    await page.locator('#destination').fill('Belagavi');
    await expect(page.locator('aside').getByText('Belagavi').first()).toBeVisible({ timeout: 10_000 });

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
    expect(realErrors(errors)).toEqual([]);
  });
});
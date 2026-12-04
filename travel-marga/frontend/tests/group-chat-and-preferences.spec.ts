/**
 * Focused, deterministic E2E coverage for the two new features:
 *
 *   1. Safety Preferences  — `group_preference` (ladies_only / gents_only / both)
 *      filter pills on /community, the GroupPreferenceSelector in the
 *      "Share My Trip" picker, and the safety badge rendered inside
 *      TripInviteCard + ApplyToJoinDialog.
 *   2. Private Trip Group Chat — the members-only TripGroupChat drawer on
 *      /trips/{id} (privacy banner, member chips + host crown, composer,
 *      message send) and the fact that non-members never see it.
 *
 * Everything is mocked at the network layer (Supabase auth + REST + the
 * FastAPI backend) so the suite is fast and never touches a live LLM / DB.
 *
 * Run with:  npx playwright test tests/group-chat-and-preferences.spec.ts
 */

import { test, expect } from '@playwright/test';
import type { Page, Route } from '@playwright/test';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const API_BASE = 'http://localhost:8000/api/v1';
const SUPA_ORIGIN = 'https://hmyenwkqssknqcboatuz.supabase.co';
// @supabase/ssr stores the session in a cookie keyed by the project ref.
const SB_COOKIE = 'sb-hmyenwkqssknqcboatuz-auth-token';

interface TestUser {
  id: string;
  email: string;
  display_name: string;
}

const HOST: TestUser = { id: 'user_host', email: 'host@example.com', display_name: 'Host User' };

// ---------------------------------------------------------------------------
// Helpers — base64url / fake JWT / session cookie
// ---------------------------------------------------------------------------

function b64url(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function fakeJwt(payload: Record<string, unknown>): string {
  const header = b64url({ alg: 'HS256', typ: 'JWT' });
  const body = b64url(payload);
  // Signature is never verified because /auth/v1/user is intercepted.
  return `${header}.${body}.sig`;
}

/**
 * Seed a valid-looking Supabase session cookie and intercept the two Supabase
 * calls the app makes on boot (`GET /auth/v1/user` and the `profiles` select).
 */
async function seedAuth(page: Page, user: TestUser = HOST): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + 60 * 60 * 24 * 365; // +1 year → never triggers a refresh
  const access_token = fakeJwt({
    sub: user.id,
    email: user.email,
    aud: 'authenticated',
    role: 'authenticated',
    iat: now,
    exp,
  });

  const sessionUser = {
    id: user.id,
    email: user.email,
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: { display_name: user.display_name },
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const session = {
    access_token,
    refresh_token: 'fake-refresh-token',
    expires_in: 3600,
    expires_at: exp,
    token_type: 'bearer',
    user: sessionUser,
  };

  // @supabase/ssr base64url-encodes the JSON session with a `base64-` prefix.
  const cookieValue = 'base64-' + Buffer.from(JSON.stringify(session)).toString('base64url');
  await page.context().addCookies([
    { name: SB_COOKIE, value: cookieValue, domain: 'localhost', path: '/' },
  ]);

  // Catch-all so no Supabase request ever escapes to the real project.
  await page.route(`${SUPA_ORIGIN}/**`, async (route: Route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  // Specific handlers (registered last → matched first).
  await page.route('**/auth/v1/user', async (route: Route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(sessionUser) });
  });
  await page.route('**/rest/v1/profiles*', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: user.id, email: user.email, display_name: user.display_name, avatar_url: null },
      ]),
    });
  });
}

// ---------------------------------------------------------------------------
// Helpers — backend (FastAPI) mock
// ---------------------------------------------------------------------------

interface BackendMock {
  /** Trips returned by GET /trips (also used to resolve GET /trips/{id}). */
  trips?: any[];
  /** Override GET /trips/{id}; throw to simulate a 404 (non-member). */
  getTrip?: (id: string) => any;
  /** Community feed for GET /community/messages. */
  communityMessages?: any[];
  /** GET /trips/{id}/chat payload. */
  chat?: any;
  /** Itinerary days for GET /trips/{id}/itinerary (non-empty → header actions render). */
  days?: any[];
  /** Build the 201 body for POST /trips/{id}/chat. */
  onPostChat?: (tripId: string, content: string) => any;
}

/** Kill CSS animations/transitions so Playwright never sees an "unstable" node. */
async function disableAnimations(page: Page): Promise<void> {
  await page.addStyleTag({
    content: '*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important;}',
  });
}

function json(route: Route, status: number, body: unknown): Promise<void> {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

async function mockBackend(page: Page, opts: BackendMock = {}): Promise<void> {
  const trips = opts.trips ?? [];

  await page.route(`${API_BASE}/**`, async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace('/api/v1', '');
    const method = req.method();

    // GET /trips
    if (method === 'GET' && path === '/trips') {
      return json(route, 200, { items: trips, total: trips.length, page: 1, per_page: trips.length || 1 });
    }

    // GET /trips/{id}
    let m = path.match(/^\/trips\/([^/]+)$/);
    if (method === 'GET' && m) {
      const id = decodeURIComponent(m[1]);
      if (opts.getTrip) {
        try {
          return json(route, 200, opts.getTrip(id));
        } catch {
          return json(route, 404, { detail: 'Trip not found' });
        }
      }
      const found = trips.find((t) => t.id === id);
      return found ? json(route, 200, found) : json(route, 404, { detail: 'Trip not found' });
    }

    // GET /trips/{id}/itinerary
    m = path.match(/^\/trips\/([^/]+)\/itinerary$/);
    if (method === 'GET' && m) {
      const days = opts.days ?? [];
      return json(route, 200, {
        current_version: days.length ? { days } : null,
        versions: days.length ? [{ days }] : [],
      });
    }

    // GET | POST /trips/{id}/chat
    m = path.match(/^\/trips\/([^/]+)\/chat$/);
    if (m) {
      const id = decodeURIComponent(m[1]);
      if (method === 'GET') {
        return json(route, 200, opts.chat ?? { trip_id: id, member_count: 0, members: [], messages: [] });
      }
      if (method === 'POST') {
        const body = req.postDataJSON() as { content: string };
        const saved =
          opts.onPostChat?.(id, body.content) ?? {
            id: `msg_${Date.now()}`,
            trip_id: id,
            sender_id: HOST.id,
            sender_name: HOST.display_name,
            sender_avatar: null,
            content: body.content,
            created_at: new Date().toISOString(),
          };
        return json(route, 201, saved);
      }
    }

    // GET /trips/{id}/applications (host review panel)
    m = path.match(/^\/trips\/([^/]+)\/applications$/);
    if (method === 'GET' && m) return json(route, 200, []);

    // GET | POST /community/messages
    if (path === '/community/messages' && method === 'GET') {
      return json(route, 200, opts.communityMessages ?? []);
    }
    if (path === '/community/messages' && method === 'POST') {
      const body = req.postDataJSON() as any;
      return json(route, 201, {
        id: `cm_${Date.now()}`,
        sender_id: HOST.id,
        sender_name: HOST.display_name,
        sender_avatar: null,
        message_type: body.message_type,
        content: body.content,
        trip_id: body.trip_id ?? null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    }

    // POST /trips/{id}/apply
    m = path.match(/^\/trips\/([^/]+)\/apply$/);
    if (method === 'POST' && m) {
      const body = req.postDataJSON() as any;
      return json(route, 201, {
        id: `app_${Date.now()}`,
        trip_id: decodeURIComponent(m[1]),
        applicant_id: HOST.id,
        applicant_name: HOST.display_name,
        applicant_email: HOST.email,
        intro_message: body.intro_message ?? '',
        status: 'pending',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    }

    // Safe default so nothing hits the real backend.
    return json(route, 200, []);
  });
}

// ---------------------------------------------------------------------------
// Fixtures / data builders
// ---------------------------------------------------------------------------

function trip(over: Record<string, unknown>): any {
  return {
    id: 'trip_x',
    owner_id: 'owner_x',
    title: 'Trip',
    destination: 'Kyoto, Japan',
    start_date: '2026-08-01',
    end_date: '2026-08-05',
    travelers: 3,
    budget_minor: 500000,
    currency: 'USD',
    member_count: 2,
    caller_role: 'owner',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...over,
  };
}

function inviteMessage(id: string, tripId: string, pref: string, title: string): any {
  return {
    id,
    sender_id: 'owner_x',
    sender_name: 'Owner',
    sender_avatar: null,
    message_type: 'trip_invite',
    content: JSON.stringify({
      trip_id: tripId,
      title,
      destination: 'Kyoto, Japan',
      start_date: '2026-08-01',
      end_date: '2026-08-05',
      travelers: 3,
      budget_minor: 500000,
      currency: 'USD',
      owner_id: 'owner_x',
      owner_name: 'Owner',
      group_preference: pref,
      custom_message: '',
    }),
    trip_id: tripId,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

/** A trip owned by the current user, so "My Trip Groups" + share picker work. */
const MY_TRIP = trip({ id: 'trip_mine', owner_id: HOST.id, title: 'My Kyoto Trip', caller_role: 'owner' });

const COMMUNITY_FEED = [
  inviteMessage('m_ladies', 'trip_ladies', 'ladies_only', 'Ladies Trek'),
  inviteMessage('m_gents', 'trip_gents', 'gents_only', 'Gents Trek'),
  inviteMessage('m_both', 'trip_both', 'both', 'Open Trek'),
];

// ---------------------------------------------------------------------------
// The suite — executed for both desktop and mobile viewports
// ---------------------------------------------------------------------------

for (const vp of [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 375, height: 812 },
]) {
  test.describe(`Safety Preferences & Private Group Chat — ${vp.name} (${vp.width}x${vp.height})`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('community filter pills show/hide matching trip invite cards', async ({ page }) => {
      await seedAuth(page);
      // getTrip 404 → visitor role → "Apply to Join" is available on every card.
      await mockBackend(page, { trips: [MY_TRIP], communityMessages: COMMUNITY_FEED });

      await page.goto('/community');
      await expect(page.getByRole('heading', { name: 'Community Chat' })).toBeVisible();
      await disableAnimations(page);

      // All four filter pills are visible.
      for (const label of ['All', 'Ladies', 'Gents', 'Both']) {
        await expect(page.getByRole('button', { name: label, exact: true })).toBeVisible();
      }

      // All three invite cards start visible.
      await expect(page.getByRole('heading', { name: 'Ladies Trek' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Gents Trek' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Open Trek' })).toBeVisible();

      // Filter → Ladies only.
      await page.getByRole('button', { name: 'Ladies', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Ladies Trek' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Gents Trek' })).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Open Trek' })).toHaveCount(0);

      // Filter → Gents only.
      await page.getByRole('button', { name: 'Gents', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Gents Trek' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Ladies Trek' })).toHaveCount(0);

      // Filter → Both only.
      await page.getByRole('button', { name: 'Both', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Open Trek' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Ladies Trek' })).toHaveCount(0);

      // Back to All → everything returns.
      await page.getByRole('button', { name: 'All', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Ladies Trek' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Gents Trek' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Open Trek' })).toBeVisible();
    });

    test('"Share My Trip" picker works and renders the safety badge on invite cards', async ({ page }) => {
      await seedAuth(page);
      await mockBackend(page, { trips: [MY_TRIP], communityMessages: COMMUNITY_FEED });

      await page.goto('/community');
      await expect(page.getByRole('heading', { name: 'Community Chat' })).toBeVisible();
      await disableAnimations(page);

      // "My Trip Groups" quick-switcher links to the trip.
      await expect(page.getByRole('heading', { name: 'My Trip Groups' })).toBeVisible();
      await expect(page.getByRole('link', { name: /My Kyoto Trip/ })).toHaveAttribute('href', '/trips/trip_mine');

      // Open the share picker and choose a trip → the "Sharing:" chip appears.
      await page.getByRole('button', { name: /Share My Trip/ }).click();
      await page.getByRole('button', { name: 'My Kyoto Trip', exact: true }).click();
      await expect(page.getByText('Sharing: My Kyoto Trip')).toBeVisible();

      // The safety badge is rendered inside a TripInviteCard (ladies trip).
      const ladiesCard = page.locator('div.glass-card', { has: page.getByRole('heading', { name: 'Ladies Trek' }) });
      await expect(ladiesCard.getByText('Ladies Only')).toBeVisible();
    });

    test('GroupPreferenceSelector (trip detail) exposes all 3 selectable options', async ({ page }) => {
      await seedAuth(page);
      await mockBackend(page, {
        trips: [trip({ id: 'trip_pref', owner_id: HOST.id, title: 'Pref Trip', caller_role: 'owner' })],
        days: [{ id: 'day_1', day_index: 1, date: '2026-08-01', theme: 'Arrival', version: 1, activities: [] }],
      });

      await page.goto('/trips/trip_pref');
      await expect(page.getByRole('heading', { name: 'Pref Trip' })).toBeVisible();
      await disableAnimations(page);

      const selector = page.getByRole('radiogroup', { name: 'Group preference' });
      await expect(selector).toBeVisible();

      // All three options are selectable and toggle aria-checked.
      for (const label of ['Ladies Only', 'Gents Only', 'Both Allowed']) {
        const radio = selector.getByRole('radio', { name: label });
        await expect(radio).toBeVisible();
        await radio.click();
        await expect(radio).toHaveAttribute('aria-checked', 'true');
      }
    });

    test('ApplyToJoinDialog shows the restricted-trip safety badge', async ({ page }) => {
      await seedAuth(page);
      await mockBackend(page, { trips: [MY_TRIP], communityMessages: COMMUNITY_FEED });

      await page.goto('/community');
      await expect(page.getByRole('heading', { name: 'Community Chat' })).toBeVisible();
      await disableAnimations(page);

      const ladiesCard = page.locator('div.glass-card', { has: page.getByRole('heading', { name: 'Ladies Trek' }) });
      await ladiesCard.getByRole('button', { name: /Apply to Join/ }).click();

      const dialog = page.getByRole('dialog', { name: 'Apply to Join' });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText('This trip is restricted to:')).toBeVisible();
      await expect(dialog.getByText('Ladies Only')).toBeVisible();
    });

    test('member/host can open the private group chat drawer and send a message', async ({ page }) => {
      await seedAuth(page);
      await mockBackend(page, {
        trips: [trip({ id: 'trip_chat', owner_id: HOST.id, title: 'Chat Trip', caller_role: 'owner' })],
        chat: {
          trip_id: 'trip_chat',
          member_count: 2,
          members: [
            { user_id: HOST.id, role: 'owner', display_name: 'Host User', avatar_url: null },
            { user_id: 'user_co', role: 'member', display_name: 'Co Traveler', avatar_url: null },
          ],
          messages: [],
        },
      });

      await page.goto('/trips/trip_chat');
      await expect(page.getByRole('heading', { name: 'Chat Trip' })).toBeVisible();
      await disableAnimations(page);

      // Launcher → drawer.
      await page.getByRole('button', { name: 'Open trip group chat' }).click();
      const drawer = page.getByRole('dialog', { name: 'Trip group chat' });
      await expect(drawer).toBeVisible();

      // Privacy banner + member chips (with host crown) + composer.
      await expect(drawer.getByText(/visible only to trip members/)).toBeVisible();
      await expect(drawer.getByText('Host User')).toBeVisible();
      await expect(drawer.getByText('Co Traveler')).toBeVisible();
      await expect(drawer.locator('.lucide-crown').first()).toBeVisible();

      const composer = drawer.locator('textarea');
      await expect(composer).toBeVisible();

      // Drawer must not cause horizontal overflow (header / cards stay intact).
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);

      // Send a message and see it render in the list.
      await composer.fill('Hello group from the E2E test');
      await composer.press('Enter');
      await expect(drawer.getByText('Hello group from the E2E test')).toBeVisible();
    });

    test('a non-member (viewer) never sees the private group chat', async ({ page }) => {
      await seedAuth(page);
      await mockBackend(page, {
        trips: [trip({ id: 'trip_chat', owner_id: 'owner_x', title: 'Chat Trip', caller_role: 'viewer' })],
      });

      await page.goto('/trips/trip_chat');
      await expect(page.getByRole('heading', { name: 'Chat Trip' })).toBeVisible();

      // No launcher, no drawer → no access to the private chat.
      await expect(page.getByRole('button', { name: 'Open trip group chat' })).toHaveCount(0);
      await expect(page.getByRole('dialog', { name: 'Trip group chat' })).toHaveCount(0);
    });
  });
}
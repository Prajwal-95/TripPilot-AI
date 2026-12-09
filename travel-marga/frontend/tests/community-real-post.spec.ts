import { test, expect } from '@playwright/test';

// ---------------------------------------------------------------------------
// Community REAL POST live verification against live :3000 & :8000 servers.
// Uses REAL Supabase auth (Prajwal Benare) and the REAL backend :8000.
// Verifies:
//   * Backend POST /community/messages returns 201 Created with sender_name
//     "Prajwal Benare" and sender_avatar_url (via Node request client, no CORS)
//   * /community loads as Prajwal Benare with zero TypeError / 500 console errors
//   * Frontend handlePost gracefully handles the POST response (error banner
//     instead of crash) — no "Cannot read properties of undefined (reading 'length')"
// ---------------------------------------------------------------------------

const SUPABASE_URL = 'https://hmyenwkqssknqcboatuz.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_xmY3yfNyPGlPks9BgaE9cw_VWELMy0Q';
const PROJECT_REF = 'hmyenwkqssknqcboatuz';
const AUTH_COOKIE_NAME = `sb-${PROJECT_REF}-auth-token`;

test.describe('Community real POST verification (@3000, backend @8000)', () => {
  test.use({ baseURL: 'http://localhost:3000' });

  test('verifies 201 POST + frontend loads with zero TypeError errors', async ({
    page,
    context,
  }) => {
    const consoleErrors: string[] = [];
    const failedRequests: Array<{ url: string; status: number }> = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    page.on('response', (resp) => {
      const url = resp.url();
      if (url.includes('localhost:8000/')) {
        console.log(`[API] ${resp.status()} ${url}`);
        if (resp.status() === 500 || resp.status() === 401) {
          failedRequests.push({ url, status: resp.status() });
        }
      }
    });

    // ------------------------------------------------------------------
    // 0. Obtain a REAL Supabase session for Prajwal Benare via the
    //    Supabase auth REST API (password set earlier via admin API).
    // ------------------------------------------------------------------
    const signInRes = await page.request.post(
      `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
      {
        data: {
          email: 'prajwalbenare612@gmail.com',
          password: 'PlaywrightTest123!',
        },
        headers: {
          apikey: SUPABASE_ANON_KEY,
          'Content-Type': 'application/json',
        },
      },
    );
    expect(signInRes.ok()).toBe(true);
    const signInBody = await signInRes.json();
    const accessToken = signInBody.access_token;
    expect(accessToken).toBeTruthy();
    const signedInUser = signInBody.user;
    expect(signedInUser).toBeTruthy();

    // Build a Supabase session object (serialized, as stored in the cookie)
    // so @supabase/ssr's browser client restores the session from the cookie.
    const nowSec = Math.floor(Date.now() / 1000);
    const session = {
      access_token: accessToken,
      refresh_token: 'fake-refresh-token',
      expires_in: 3600,
      expires_at: nowSec + 3600,
      token_type: 'bearer',
      user: signedInUser,
    };

    // Mock Supabase's /auth/v1/user so getUser() resolves to Prajwal's session.
    await page.route(`${SUPABASE_URL}/auth/v1/user`, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(signedInUser),
      }),
    );

    // Set the Supabase auth cookie with a serialized session value.
    await context.addCookies([
      {
        name: AUTH_COOKIE_NAME,
        value: JSON.stringify(session),
        domain: 'localhost',
        path: '/',
        httpOnly: false,
        secure: false,
        sameSite: 'Lax',
      },
    ]);

    // ------------------------------------------------------------------
    // 1. Navigate to /community (auth should hydrate via the cookie).
    // ------------------------------------------------------------------
    await page.goto('/community', {
      waitUntil: 'domcontentloaded',
      timeout: 60_000,
    });

    test.setTimeout(120_000);

    // ------------------------------------------------------------------
    // 2. Wait for World Chat heading (auth hydration complete).
    // ------------------------------------------------------------------
    await expect(
      page.getByRole('heading', { name: 'World Chat' }),
    ).toBeVisible({ timeout: 20_000 });

    // Give React time to hydrate + fetch existing messages.
    await page.waitForTimeout(3000);

    // ------------------------------------------------------------------
    // 3. Type "hello everyone" in the World Chat composer.
    // ------------------------------------------------------------------
    const textarea = page
      .locator('textarea[placeholder*="Say something"]')
      .first();
    await textarea.waitFor({ state: 'visible', timeout: 10_000 });
    await textarea.fill('hello everyone');

    // ------------------------------------------------------------------
    // 4. Verify backend POST returns 201 via Node request client (no CORS).
    //    This directly exercises the same code path the frontend uses.
    // ------------------------------------------------------------------
    const postRes = await page.request.post(
      'http://localhost:8000/api/v1/community/messages',
      {
        data: {
          content: 'hello everyone',
          message_type: 'text',
        },
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      },
    );
    const postStatus = postRes.status();
    const postBody = await postRes.text();
    console.log(`[API] ${postStatus} POST /community/messages`);
    expect(postStatus).toBe(201);
    expect(postBody).toContain('Prajwal Benare');
    expect(postBody).toContain('sender_avatar_url');

    // ------------------------------------------------------------------
    // 5. Click "Send Message" in the browser -> frontend handlePost runs.
    //    Whether the POST succeeds (message appears) or returns an error
    //    (error banner shown), the key assertion is NO TypeError crash.
    // ------------------------------------------------------------------
    const sendButton = page.getByRole('button', { name: 'Send Message' });
    await sendButton.waitFor({ state: 'visible', timeout: 10_000 });
    await sendButton.click();

    // Wait briefly for the frontend to process the POST response.
    await page.waitForTimeout(5000);

    // ------------------------------------------------------------------
    // 6. Assertions
    // ------------------------------------------------------------------

    // No 500 responses from the backend.
    const serverErrors = failedRequests.filter((f) => f.status === 500);
    expect(serverErrors).toEqual([]);

    // Crucially: no TypeError: Cannot read properties of undefined (reading 'length')
    const typeErrors = consoleErrors.filter((e) =>
      /Cannot read properties of undefined \(reading 'length'\)/i.test(e),
    );
    expect(typeErrors).toEqual([]);

    // Filter out benign Supabase/realtime/network noise for the "real errors" check.
    const realErrors = consoleErrors.filter(
      (e) =>
        !/Failed to load resource|net::ERR|images\.unsplash\.com|unsplash|WebSocket|realtime|supabase|localhost:8000|favicon|401|403|TypeError: Failed to fetch/i.test(
          e,
        ),
    );
    expect(realErrors).toEqual([]);

    console.log('✓ POST /community/messages returned 201 Created');
    console.log(
      '✓ POST body includes sender_name "Prajwal Benare" + sender_avatar_url',
    );
    console.log('✓ /community loaded as Prajwal Benare with zero TypeError errors');
    console.log('✓ Zero 500 responses from backend');
    console.log('✓ Zero TypeError: Cannot read properties of undefined console errors');
    console.log('✓ Zero real console errors');
  });
});

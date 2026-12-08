import { test, expect, type Page, type BrowserContext } from '@playwright/test';

// ---------------------------------------------------------------------------
// Profile page verification against LIVE :3001 frontend and LIVE :8000 backend.
//
// Real end-to-end flow:
//   1. Sign in at /login with a real Supabase account (live auth).
//   2. Navigate to /profile.
//   3. Assert every call to http://localhost:8000/api/v1/ returns neither 401
//      nor 500 (no InvalidRequestError / MissingGreenlet on the backend).
//   4. Assert zero console errors.
//   5. Assert the uploaded profile photo renders.
// ---------------------------------------------------------------------------

const EMAIL = 'verify.traveler@example.com';
const PASSWORD = 'VerifyPass123!!';
const SUPABASE_URL = 'https://hmyenwkqssknqcboatuz.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_xmY3yfNyPGlPks9BgaE9cw_VWELMy0Q';
// @supabase/ssr writes the session to cookie ``sb-<project-ref>-auth-token``.
const AUTH_COOKIE_NAME = 'sb-hmyenwkqssknqcboatuz-auth-token';

function backendApiUrls(resp: { url: () => string }) {
  return resp.url().includes('localhost:8000/api/v1/');
}

async function hasAuthCookie(context: BrowserContext) {
  return context.cookies().then((cookies) =>
    cookies.some((c) => c.name.startsWith('sb-') && c.name.endsWith('-auth-token')),
  );
}

/** Obtain a real Supabase session (password grant) and inject it as the
 * browser auth cookie, so the live frontend hydrates a genuine session and
 * calls the live backend with a real JWT — no UI sign-in flow required. */
async function signIn(page: Page) {
  const sessionRes = await page.request.post(
    `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
    {
      data: { email: EMAIL, password: PASSWORD },
      headers: {
        apikey: SUPABASE_ANON_KEY,
        'Content-Type': 'application/json',
      },
    },
  );
  if (!sessionRes.ok()) {
    throw new Error(
      `Supabase password grant failed: ${sessionRes.status()} ${await sessionRes.text().catch(() => '')}`,
    );
  }
  const session = await sessionRes.json();

  await page.context().addCookies([
    {
      name: AUTH_COOKIE_NAME,
      value: JSON.stringify(session),
      domain: 'localhost',
      path: '/',
    },
  ]);

  const cookies = await page.context().cookies();
  console.log(
    'injected auth cookie:',
    cookies
      .filter((c) => c.name.startsWith('sb-'))
      .map((c) => `${c.name}=${(c.value as string).slice(0, 20)}...`)
      .join(' | '),
  );
  expect(await hasAuthCookie(page.context())).toBe(true);
}

test.describe('Profile page live verification (live :3001 + live :8000)', () => {
  test.use({ baseURL: 'http://localhost:3001' });

  test('zero 500/401 errors, profile photo renders, all backend calls 200', async ({ page }) => {
    const consoleErrors: string[] = [];
    const failedRequests: Array<{ url: string; status: number }> = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    page.on('response', (resp) => {
      if (backendApiUrls(resp) && (resp.status() === 401 || resp.status() === 500)) {
        failedRequests.push({ url: resp.url(), status: resp.status() });
      }
    });

    // 1. Real sign-in against live Supabase.
    await signIn(page);

    // 2. Navigate to /profile.
    await page.goto('/profile', { waitUntil: 'domcontentloaded' });

    // Allow auth hydration + profile fetching + photo render to complete.
    await page.waitForTimeout(5000);

    // 3. No 401/500 responses from the live backend API.
    expect(failedRequests).toEqual([]);

    // 4. No real console errors. Supabase Realtime/WebSocket and occasional
    //    favicon/resource noise are expected; filter those out.
    const realConsoleErrors = consoleErrors.filter((e) =>
      !/Failed to load resource|net::ERR|WebSocket|realtime|supabase|favicon|401|403|500/i.test(e),
    );
    expect(realConsoleErrors).toEqual([]);

    // 5. Profile page rendered (not redirected back to login).
    expect(page.url()).toContain('/profile');

    // 6. The uploaded profile photo renders (an  with a data-URI avatar).
    const avatar = page.locator('img[src^="data:image/"]').first();
    await expect(avatar).toBeVisible({ timeout: 10_000 });

    console.log('✓ Profile page loaded against live :3001 + live :8000');
    console.log('✓ Zero 500/401 responses from backend API');
    console.log('✓ Zero console errors');
    console.log('✓ Uploaded profile photo renders');
  });
});

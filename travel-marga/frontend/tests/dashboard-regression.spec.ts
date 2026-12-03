import { test, expect } from '@playwright/test';

test.describe('Dashboard Runtime Regression (Initial State)', () => {
  test.beforeEach(async ({ page }) => {
    // API-based login for reliability
    const loginResp = await page.request.post('http://localhost:8000/api/v1/auth/login', {
      data: { email: 'testuser2@example.com', password: 'TestPass123!' },
    });
    const loginData = await loginResp.json();
    const token = loginData.access_token;

    const meResp = await page.request.get('http://localhost:8000/api/v1/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const user = await meResp.json();

    // Navigate to origin first to enable cookie/localStorage access
    await page.goto('/login');
    await page.context().addCookies([{
      name: 'travel-marga_session',
      value: '1',
      domain: 'localhost',
      path: '/',
    }]);
    await page.evaluate((state) => {
      localStorage.setItem('travel-marga_token', state.accessToken);
      localStorage.setItem('travel-marga-auth', JSON.stringify({ ...state, version: 0 }));
    }, { user, accessToken: token, isAuthenticated: true });

    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle', { timeout: 15000 });
    await expect(page).toHaveURL(/.*\/dashboard/);
    await page.locator('h1').first().waitFor({ state: 'visible', timeout: 10000 });
  });

  test.describe('A. Authentication and Session', () => {
    test('dashboard is protected and accessible after login', async ({ page }) => {
      await expect(page).toHaveURL(/.*\/dashboard/);
      await expect(page.locator('h1').first()).toContainText('Welcome Back');
    });
  });

  test.describe('B. No fabricated dashboard stats (TripsTab default)', () => {
    test('TripsTab does not show fake expense or AI token values', async ({ page }) => {
      // Default tab is Trips. Verify honest stat cards.
      await expect(page.locator('text=Total Trips Scheduled')).toBeVisible();
      await expect(page.locator('text=Total Settled Expenses')).toBeVisible();
      await expect(page.locator('text=AI Copilot Tokens Available')).toBeVisible();

      // Unavailable stats render as em-dash, never fabricated numbers
      await expect(page.locator('text=$1,240')).not.toBeVisible();
      await expect(page.locator('text=8,500')).not.toBeVisible();
      await expect(page.locator('text=8500')).not.toBeVisible();
      await expect(page.locator('text=8.5k')).not.toBeVisible();
    });
  });
});

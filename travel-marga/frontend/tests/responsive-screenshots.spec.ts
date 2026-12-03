import { test, expect } from '@playwright/test';

const viewports = [
  { name: 'mobile', width: 375, height: 667 },
  { name: 'mobile-large', width: 414, height: 896 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'laptop', width: 1024, height: 768 },
  { name: 'desktop', width: 1920, height: 1080 },
];

test.describe('Phase 3.9 — Responsive Verification Screenshots', () => {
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
  });

  for (const vp of viewports) {
    test(`screenshot ${vp.name}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(1000);
      await page.screenshot({
        path: `shots/phase-3.9/${vp.name}-dashboard.png`,
        fullPage: true,
      });
    });
  }
});

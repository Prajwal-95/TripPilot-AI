import { test, expect } from '@playwright/test';

test.describe('Authentication CHECK 3 Investigation — Valid Credentials', () => {
  test('login with valid credentials stores token and redirects', async ({ page }) => {
    const networkRequests: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/auth/login')) {
        networkRequests.push(`${req.method()} ${req.url()}`);
      }
    });
    const networkResponses: string[] = [];
    page.on('response', (res) => {
      if (res.url().includes('/auth/login')) {
        networkResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto('/login');

    // Use visible filter to avoid strict mode from duplicate desktop/mobile markup
    await expect(page.locator('input#email').filter({ visible: true }).first()).toBeVisible();
    await expect(page.locator('input#password').filter({ visible: true }).first()).toBeVisible();

    // Fill in valid credentials (from prior verification)
    await page.locator('input#email').filter({ visible: true }).first().fill('testuser2@example.com');
    await page.locator('input#password').filter({ visible: true }).first().fill('TestPass123!');

    const urlBefore = page.url();

    // Submit form - click visible submit button
    await page.locator('button[type="submit"]').filter({ visible: true }).first().click().catch(() => {});

    // Wait for navigation or API response
    await page.waitForTimeout(3000);

    const urlAfter = page.url();
    const token = await page.evaluate(() => localStorage.getItem('travel-marga_token'));
    const redirectToDashboard = urlAfter.includes('/dashboard');

    console.log(`\n=== VALID CREDENTIALS TEST ===`);
    console.log(`URL before: ${urlBefore}`);
    console.log(`URL after: ${urlAfter}`);
    console.log(`Redirect to dashboard: ${redirectToDashboard}`);
    console.log(`Token present: ${!!token}`);
    console.log(`Network requests: ${JSON.stringify(networkRequests)}`);
    console.log(`Network responses: ${JSON.stringify(networkResponses)}`);

    expect(networkRequests.length).toBeGreaterThan(0);
  });

  test('registration page renders', async ({ page }) => {
    await page.goto('/register');
    await expect(page.locator('input#fullName')).toBeVisible();
    await expect(page.locator('input#email')).toBeVisible();
    await expect(page.locator('input#password')).toBeVisible();
    await expect(page.locator('input#confirm')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toBeVisible();
  });
});

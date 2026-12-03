import { test, expect } from '@playwright/test';

test.describe('Authentication CHECK 3 Investigation', () => {
  test('login page renders with form elements', async ({ page }) => {
    await page.goto('/login');
    await expect(page.locator('h1').filter({ visible: true }).first()).toContainText('Your journey continues here');
    await expect(page.locator('input#email').filter({ visible: true }).first()).toBeVisible();
    await expect(page.locator('input#password').filter({ visible: true }).first()).toBeVisible();
    await expect(page.locator('button[type="submit"]').filter({ visible: true }).first()).toBeVisible();
  });

  test('form submission triggers API call and handles invalid credentials', async ({ page }) => {
    // Listen for all console messages and network requests
    const consoleMessages: string[] = [];
    page.on('console', (msg) => consoleMessages.push(msg.text()));
    const networkRequests: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/auth/login')) {
        networkRequests.push(`${req.method()} ${req.url()}`);
      }
    });

    await page.goto('/login');

    // Fill in invalid credentials
    await page.fill('input#email', 'nonexistent@example.com');
    await page.fill('input#password', 'WrongPassword123!');

    // Record URL before submit
    const urlBefore = page.url();

    // Submit form
    await page.click('button[type="submit"]');

    // Wait a moment for any navigation or API call
    await page.waitForTimeout(2000);

    const urlAfter = page.url();

    // Check if page reloaded (URL unchanged means no redirect)
    const pageReloaded = urlBefore === urlAfter;

    // Check if API request was made
    const apiCalled = networkRequests.length > 0;

    // Check for error message
    const errorVisible = await page.getByRole('paragraph').filter({ hasText: 'Request failed with status' }).first().isVisible();

    // Log findings
    console.log(`\n=== AUTH CHECK 3 RESULTS ===`);
    console.log(`URL before: ${urlBefore}`);
    console.log(`URL after: ${urlAfter}`);
    console.log(`Page reloaded (no redirect): ${pageReloaded}`);
    console.log(`API request made: ${apiCalled}`);
    console.log(`Network requests: ${JSON.stringify(networkRequests)}`);
    console.log(`Error message visible: ${errorVisible}`);
    console.log(`Console messages: ${JSON.stringify(consoleMessages.slice(-10))}`);

    // We expect: API called, error shown, no redirect for invalid creds
    expect(apiCalled).toBe(true);
  });

  test('check localStorage token after login attempt', async ({ page }) => {
    await page.goto('/login');

    await page.fill('input#email', 'testuser@example.com');
    await page.fill('input#password', 'TestPass123!');
    await page.click('button[type="submit"]');

    await page.waitForTimeout(2000);

    const token = await page.evaluate(() => localStorage.getItem('travel-marga_token'));
    const currentUrl = page.url();

    console.log(`\n=== TOKEN CHECK ===`);
    console.log(`Token present: ${!!token}`);
    console.log(`Current URL: ${currentUrl}`);
    console.log(`Redirect to dashboard: ${currentUrl.includes('/dashboard')}`);
  });
});

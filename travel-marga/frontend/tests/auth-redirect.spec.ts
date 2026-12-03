import { test, expect } from '@playwright/test';

test.describe('Authentication CHECK 3 — Redirect Investigation', () => {
  test('direct navigation to /dashboard with token in localStorage', async ({ page }) => {
    // First, set the token in localStorage (simulating successful login)
    await page.goto('/login');
    await page.evaluate(() => {
      localStorage.setItem('travel-marga_token', 'fake-test-token');
    });

    // Now try to navigate to /dashboard
    await page.goto('/dashboard');

    await page.waitForTimeout(2000);

    const currentUrl = page.url();
    const isOnDashboard = currentUrl.includes('/dashboard');
    const isOnLogin = currentUrl.includes('/login');

    console.log(`\n=== DIRECT DASHBOARD NAVIGATION ===`);
    console.log(`Current URL: ${currentUrl}`);
    console.log(`Is on dashboard: ${isOnDashboard}`);
    console.log(`Is on login: ${isOnLogin}`);

    // Check console messages
    const consoleMessages: string[] = [];
    page.on('console', (msg) => consoleMessages.push(msg.text()));
    console.log(`Console: ${JSON.stringify(consoleMessages.slice(-5))}`);

    // This test just documents behavior - we expect redirect to /login due to middleware
  });

  test('login page - check for router errors on submit', async ({ page }) => {
    const consoleMessages: string[] = [];
    page.on('console', (msg) => consoleMessages.push(msg.text()));

    await page.goto('/login');
    await page.locator('input#email').filter({ visible: true }).first().fill('testuser2@example.com');
    await page.locator('input#password').filter({ visible: true }).first().fill('TestPass123!');
    await page.locator('button[type="submit"]').filter({ visible: true }).first().click().catch(() => {});

    await page.waitForTimeout(3000);

    const currentUrl = page.url();
    const errors = consoleMessages.filter(m => m.includes('Error') || m.includes('error') || m.includes('Warning'));

    console.log(`\n=== LOGIN SUBMIT CONSOLE ===`);
    console.log(`Current URL: ${currentUrl}`);
    console.log(`Console errors/warnings: ${JSON.stringify(errors)}`);
    console.log(`All console: ${JSON.stringify(consoleMessages.slice(-10))}`);
  });
});

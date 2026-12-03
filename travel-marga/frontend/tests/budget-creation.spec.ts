import { test, expect } from '@playwright/test';

test.describe('Trip Budget Creation', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
    await page.locator('input#email').filter({ visible: true }).first().fill('testuser2@example.com');
    await page.locator('input#password').filter({ visible: true }).first().fill('TestPass123!');
    await page.locator('button[type="submit"]').filter({ visible: true }).first().click();
    await page.waitForURL(/.*\/dashboard/, { timeout: 10000 });
  });

  test('budget field and currency selector exist', async ({ page }) => {
    await page.locator('button').filter({ hasText: 'Trips Dashboard', visible: true }).first().click();
    await page.waitForTimeout(500);
    await page.locator('button').filter({ hasText: 'Plan a New Trip', visible: true }).first().click();
    await page.waitForTimeout(500);

    await expect(page.locator('#modal-trip-budget')).toBeVisible();
    await expect(page.locator('#modal-trip-currency')).toBeVisible();
    // Default currency is INR
    await expect(page.locator('#modal-trip-currency')).toHaveValue('INR');
    // Budget label shows ₹ symbol
    await expect(page.locator('label[for="modal-trip-budget"]')).toContainText('₹');
  });

  test('switching currency to USD updates label to $', async ({ page }) => {
    await page.locator('button').filter({ hasText: 'Trips Dashboard', visible: true }).first().click();
    await page.waitForTimeout(500);
    await page.locator('button').filter({ hasText: 'Plan a New Trip', visible: true }).first().click();
    await page.waitForTimeout(500);

    await page.locator('#modal-trip-currency').selectOption('USD');
    await expect(page.locator('#modal-trip-currency')).toHaveValue('USD');
    await expect(page.locator('label[for="modal-trip-budget"]')).toContainText('$');
  });

  test('empty budget is rejected with error', async ({ page }) => {
    await page.locator('button').filter({ hasText: 'Trips Dashboard', visible: true }).first().click();
    await page.waitForTimeout(500);
    await page.locator('button').filter({ hasText: 'Plan a New Trip', visible: true }).first().click();
    await page.waitForTimeout(500);

    await page.locator('#modal-trip-budget').fill('');
    await page.locator('button').filter({ hasText: 'Create', visible: true }).first().click();
    await page.waitForTimeout(500);

    await expect(page.locator('#modal-trip-budget')).toHaveValue('');
    // Modal should remain open (no toast success, error shown)
    await expect(page.locator('h2').filter({ hasText: 'Plan a New Trip' })).toBeVisible();
  });

  test('zero budget is rejected', async ({ page }) => {
    await page.locator('button').filter({ hasText: 'Trips Dashboard', visible: true }).first().click();
    await page.waitForTimeout(500);
    await page.locator('button').filter({ hasText: 'Plan a New Trip', visible: true }).first().click();
    await page.waitForTimeout(500);

    await page.locator('#modal-trip-budget').fill('0');
    await page.locator('button').filter({ hasText: 'Create', visible: true }).first().click();
    await page.waitForTimeout(500);

    await expect(page.locator('h2').filter({ hasText: 'Plan a New Trip' })).toBeVisible();
  });

  test('negative budget is rejected', async ({ page }) => {
    await page.locator('button').filter({ hasText: 'Trips Dashboard', visible: true }).first().click();
    await page.waitForTimeout(500);
    await page.locator('button').filter({ hasText: 'Plan a New Trip', visible: true }).first().click();
    await page.waitForTimeout(500);

    await page.locator('#modal-trip-budget').fill('-100');
    await page.locator('button').filter({ hasText: 'Create', visible: true }).first().click();
    await page.waitForTimeout(500);

    await expect(page.locator('h2').filter({ hasText: 'Plan a New Trip' })).toBeVisible();
  });

  test('invalid decimal with more than 2 places is rejected', async ({ page }) => {
    await page.locator('button').filter({ hasText: 'Trips Dashboard', visible: true }).first().click();
    await page.waitForTimeout(500);
    await page.locator('button').filter({ hasText: 'Plan a New Trip', visible: true }).first().click();
    await page.waitForTimeout(500);

    await page.locator('#modal-trip-budget').fill('10.123');
    await page.locator('button').filter({ hasText: 'Create', visible: true }).first().click();
    await page.waitForTimeout(500);

    await expect(page.locator('h2').filter({ hasText: 'Plan a New Trip' })).toBeVisible();
  });

  test('INR budget converts to paise correctly', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/api/v1/trips') && req.method() === 'POST') {
        requests.push(req.postDataJSON?.() ?? '');
      }
    });

    await page.locator('button').filter({ hasText: 'Trips Dashboard', visible: true }).first().click();
    await page.waitForTimeout(500);
    await page.locator('button').filter({ hasText: 'Plan a New Trip', visible: true }).first().click();
    await page.waitForTimeout(500);

    await page.locator('#modal-trip-budget').fill('1234.56');
    await page.locator('#modal-trip-currency').selectOption('INR');
    await page.locator('#modal-trip-title').fill('INR Budget Trip');
    await page.locator('#modal-trip-destination').fill('INR City');
    await page.locator('#modal-trip-start').fill('2026-12-10');
    await page.locator('#modal-trip-end').fill('2026-12-15');
    await page.locator('button').filter({ hasText: 'Create', visible: true }).first().click();
    await page.waitForTimeout(2000);

    // ₹1234.56 → 123456 paise
    const payload = requests.find((r) => r && typeof r === 'object' && (r as any).budget_minor === 123456);
    expect(payload).toBeTruthy();
    // Modal should close on success
    await expect(page.locator('h2').filter({ hasText: 'Plan a New Trip' })).not.toBeVisible();
  });

  test('USD budget converts to cents correctly', async ({ page }) => {
    const requests: any[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/api/v1/trips') && req.method() === 'POST') {
        requests.push(req.postDataJSON?.());
      }
    });

    await page.locator('button').filter({ hasText: 'Trips Dashboard', visible: true }).first().click();
    await page.waitForTimeout(500);
    await page.locator('button').filter({ hasText: 'Plan a New Trip', visible: true }).first().click();
    await page.waitForTimeout(500);

    await page.locator('#modal-trip-budget').fill('99.99');
    await page.locator('#modal-trip-currency').selectOption('USD');
    await page.locator('#modal-trip-title').fill('USD Budget Trip');
    await page.locator('#modal-trip-destination').fill('USD City');
    await page.locator('#modal-trip-start').fill('2026-12-10');
    await page.locator('#modal-trip-end').fill('2026-12-15');
    await page.locator('button').filter({ hasText: 'Create', visible: true }).first().click();
    await page.waitForTimeout(2000);

    // $99.99 → 9999 cents, currency USD
    const payload = requests.find((r) => r && r.budget_minor === 9999 && r.currency === 'USD');
    expect(payload).toBeTruthy();
    await expect(page.locator('h2').filter({ hasText: 'Plan a New Trip' })).not.toBeVisible();
  });

  test('trip persists with correct budget and currency after refresh', async ({ page }) => {
    await page.locator('button').filter({ hasText: 'Trips Dashboard', visible: true }).first().click();
    await page.waitForTimeout(500);
    await page.locator('button').filter({ hasText: 'Plan a New Trip', visible: true }).first().click();
    await page.waitForTimeout(500);

    await page.locator('#modal-trip-budget').fill('5000');
    await page.locator('#modal-trip-currency').selectOption('INR');
    await page.locator('#modal-trip-title').fill('Persist Budget Trip');
    await page.locator('#modal-trip-destination').fill('Persist City');
    await page.locator('#modal-trip-start').fill('2026-12-10');
    await page.locator('#modal-trip-end').fill('2026-12-15');
    await page.locator('button').filter({ hasText: 'Create', visible: true }).first().click();
    await page.waitForTimeout(2000);

    await expect(page.locator('h2').filter({ hasText: 'Plan a New Trip' })).not.toBeVisible();

    // Refresh dashboard
    await page.reload();
    await page.waitForTimeout(2000);

    // Trip should display with ₹5,000 (INR, formatBudget drops .00 for round numbers)
    await expect(page.locator('text=Persist Budget Trip').first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('text=₹5,000').first()).toBeVisible({ timeout: 10000 });
  });

  test('double submission is prevented', async ({ page }) => {
    const requests: any[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/api/v1/trips') && req.method() === 'POST') {
        requests.push(req.postDataJSON?.());
      }
    });

    await page.locator('button').filter({ hasText: 'Trips Dashboard', visible: true }).first().click();
    await page.waitForTimeout(500);
    await page.locator('button').filter({ hasText: 'Plan a New Trip', visible: true }).first().click();
    await page.waitForTimeout(500);

    await page.locator('#modal-trip-budget').fill('100');
    await page.locator('#modal-trip-currency').selectOption('USD');
    await page.locator('#modal-trip-title').fill('Double Submit Trip');
    await page.locator('#modal-trip-destination').fill('Double City');
    await page.locator('#modal-trip-start').fill('2026-12-10');
    await page.locator('#modal-trip-end').fill('2026-12-15');

    // Click create once
    await page.locator('button').filter({ hasText: 'Create', visible: true }).first().click();
    // Button should be disabled immediately after first click (submit guard engaged)
    await expect(page.locator('button').filter({ hasText: 'Creating', visible: true }).first()).toBeDisabled({ timeout: 5000 });
    // Modal should close on success
    await page.waitForTimeout(2000);
    await expect(page.locator('h2').filter({ hasText: 'Plan a New Trip' })).not.toBeVisible();

    // Only one request should have been made
    expect(requests.length).toEqual(1);
    expect(requests[0].budget_minor).toEqual(10000);
    expect(requests[0].currency).toEqual('USD');
  });
});

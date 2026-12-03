import { test, expect } from '@playwright/test';

test('desktop dark mode screenshot', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  // Login in this single session
  await page.goto('/login');
  await page.locator('input#email:visible').fill('testuser2@example.com');
  await page.locator('input#password:visible').fill('TestPass123!');
  await page.locator('button[type="submit"]:visible').first().click();
  await page.waitForURL(/.*\/dashboard/, { timeout: 10000 });

  // Verify we're on dashboard
  await expect(page.locator('h1').first()).toContainText('Welcome Back');

  // Open profile dropdown and enable dark mode
  const profileButton = page.locator('button').filter({ has: page.locator('span.bg-terracotta-glow') }).first();
  await profileButton.click();
  await page.waitForTimeout(800);

  // Click dark mode toggle
  const toggle = page.locator('li').filter({ hasText: 'Toggle Dark Mode' }).first();
  await expect(toggle).toBeVisible();
  await toggle.click();
  await page.waitForTimeout(800);

  // Verify dark mode is active on the layout container
  const layoutDiv = page.locator('div.min-h-screen').first();
  await expect(layoutDiv).toHaveClass(/bg-gray-900/);

  // Capture screenshot
  await page.screenshot({
    path: 'shots/phase-3.5/desktop-1440x900-dashboard-dark.png',
    fullPage: true,
  });
});

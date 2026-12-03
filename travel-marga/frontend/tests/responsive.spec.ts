import { test, expect } from '@playwright/test';

const viewports = [
  { name: 'desktop-1440x900', width: 1440, height: 900 },
  { name: 'laptop-1280x800', width: 1280, height: 800 },
  { name: 'tablet-768x1024', width: 768, height: 1024 },
  { name: 'mobile-390x844', width: 390, height: 844 },
  { name: 'small-mobile-320x700', width: 320, height: 700 },
];

test.describe('Responsive and Visual Verification', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
    await page.locator('input#email').filter({ visible: true }).first().fill('testuser2@example.com');
    await page.locator('input#password').filter({ visible: true }).first().fill('TestPass123!');
    await page.locator('button[type="submit"]').filter({ visible: true }).first().click();
    await page.waitForURL(/.*\/dashboard/, { timeout: 10000 });
  });

  test('login page renders correctly', async ({ page }) => {
    await page.goto('/login');
    await expect(page.locator('h1').filter({ visible: true }).first()).toContainText('Your journey continues here');
    await expect(page.locator('input#email').first()).toBeVisible();
    await expect(page.locator('input#password').first()).toBeVisible();
  });

  for (const vp of viewports) {
    test(`viewport ${vp.name} (${vp.width}x${vp.height}) — no horizontal overflow`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/dashboard');
      await page.waitForTimeout(1000);

      // Check for horizontal overflow
      const bodyWidth = await page.evaluate(() => document.body.scrollWidth);
      const windowWidth = await page.evaluate(() => window.innerWidth);
      const overflow = bodyWidth > windowWidth;

      console.log(`\n=== ${vp.name} ===`);
      console.log(`Body scroll width: ${bodyWidth}, Window width: ${windowWidth}, Horizontal overflow: ${overflow}`);

      expect(overflow).toBe(false);
    });

    test(`viewport ${vp.name} — all five tabs accessible`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/dashboard');
      await page.waitForTimeout(1000);

      const tabLabels = ['Trips Dashboard', 'Expense Splitter', 'AI Copilot Chat', 'Secure Document Vault', 'Subscription Tiers'];
      for (const label of tabLabels) {
        const tab = page.locator('button').filter({ hasText: label }).first();
        if (await tab.isVisible()) {
          await tab.click();
          await page.waitForTimeout(500);
        } else {
          // On mobile/tablet, need to open drawer first
          const menuButton = page.locator('button[aria-label="Open navigation menu"]').first();
          if (await menuButton.isVisible()) {
            await menuButton.click();
            await page.waitForTimeout(500);
            const drawer = page.locator('[aria-label="Navigation menu"]').first();
            await expect(drawer).toBeVisible({ timeout: 5000 });
            const drawerTab = drawer.locator('button').filter({ hasText: label }).first();
            await expect(drawerTab).toBeVisible();
            await drawerTab.click();
            await page.waitForTimeout(500);
          }
        }
      }
    });

    test(`viewport ${vp.name} — capture screenshot light mode`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/dashboard');
      await page.waitForTimeout(1000);
      await page.screenshot({
        path: `shots/phase-3.4/${vp.name}-dashboard-light.png`,
        fullPage: true,
      });
    });

    test(`viewport ${vp.name} — capture screenshot dark mode`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/dashboard');
      await page.waitForTimeout(1000);

      // Toggle dark mode via profile dropdown
      const profileButton = page.locator('button').filter({ has: page.locator('span.bg-terracotta-glow') }).first();
      if (await profileButton.isVisible()) {
        await profileButton.click();
        await page.waitForTimeout(500);
        await page.locator('text=Toggle Dark Mode').first().click();
        await page.waitForTimeout(500);
      }

      await page.screenshot({
        path: `shots/phase-3.4/${vp.name}-dashboard-dark.png`,
        fullPage: true,
      });
    });
  }

  test('mobile navigation drawer opens and closes', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/dashboard');
    await page.waitForTimeout(1000);

    // Open drawer
    const menuButton = page.locator('button[aria-label="Open navigation menu"]').first();
    await expect(menuButton).toBeVisible();
    await menuButton.click();
    await page.waitForTimeout(500);

    // Verify drawer is open
    const drawer = page.locator('[aria-label="Navigation menu"]').first();
    await expect(drawer).toBeVisible();

    // Close drawer
    const closeButton = page.locator('button[aria-label="Close navigation menu"]').first();
    await closeButton.click();
    await page.waitForTimeout(500);
    await expect(drawer).not.toBeVisible();
  });

  test('Create Trip modal fits on small screens', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto('/dashboard');
    await page.waitForTimeout(1000);

    await page.locator('button').filter({ hasText: 'Plan a New Trip' }).first().click();
    await page.waitForTimeout(500);

    await expect(page.locator('h2').filter({ hasText: 'Plan a New Trip' })).toBeVisible();

    // Verify modal fits within viewport
    const modal = page.locator('div.bg-sand-25.border.border-borderSoft').first();
    const modalBox = await modal.boundingBox();
    const viewport = page.viewportSize();

    console.log(`\n=== Small Mobile Modal ===`);
    console.log(`Modal width: ${modalBox?.width}, Viewport width: ${viewport?.width}`);
    console.log(`Modal fits: ${modalBox ? modalBox.width <= viewport!.width : false}`);

    expect(modalBox?.width).toBeLessThanOrEqual(viewport!.width);
  });
});

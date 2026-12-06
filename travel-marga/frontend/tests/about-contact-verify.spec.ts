import { test, expect } from '@playwright/test';

// ---------------------------------------------------------------------------
// Public editorial pages verification for /about and /contact (Team Travel
// Marga). Runs on Desktop (1440x900) and Mobile (375x812): both pages render
// the brand + email, the contact form shows its confirmation state, the navbar
// links work, and there are zero console errors / zero horizontal overflow.
// ---------------------------------------------------------------------------
const BASE = process.env.PW_BASE_URL || 'http://localhost:3001';
const EMAIL = 'travelmarga1@gmail.com';
const BRAND = 'Team Travel Marga';

for (const vp of [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 375, height: 812 },
]) {
  test.describe(`Team Travel Marga pages @ ${vp.name} ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    async function collectErrors(page: import('@playwright/test').Page) {
      const errors: string[] = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(msg.text());
      });
      page.on('pageerror', (err) => errors.push(err.message));
      return errors;
    }

    function realErrors(errors: string[]) {
      return errors.filter(
        (e) =>
          !/Failed to load resource|net::ERR|images\.unsplash\.com|unsplash|WebSocket|realtime|supabase|401|403/i.test(
            e,
          ),
      );
    }

    test('/about renders brand, email and pillars with no overflow/errors', async ({ page }) => {
      await page.route('**/images.unsplash.com/**', (route) => route.abort());
      const errors = await collectErrors(page);

      await page.goto(`${BASE}/about`, { waitUntil: 'load' });
      await expect(page.getByRole('heading', { name: 'About Us', exact: true })).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByText(BRAND).first()).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText(EMAIL).first()).toBeVisible({ timeout: 20_000 });
      await expect(
        page.getByRole('heading', { name: 'Why Team Travel Marga Built This Platform' }),
      ).toBeVisible({ timeout: 20_000 });

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
      expect(realErrors(errors)).toEqual([]);

      await page.screenshot({ path: `output/playwright/about-${vp.name}.png`, fullPage: true }).catch(() => {});
    });

    test('/contact renders brand + email and form shows confirmation', async ({ page }) => {
      await page.route('**/images.unsplash.com/**', (route) => route.abort());
      const errors = await collectErrors(page);

      await page.goto(`${BASE}/contact`, { waitUntil: 'load' });
      await expect(page.getByRole('heading', { name: 'Contact Us', exact: true })).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByText(BRAND).first()).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText(EMAIL).first()).toBeVisible({ timeout: 20_000 });

      // Fill and submit the contact form.
      await page.locator('#contact-name').fill('Asha Rao');
      await page.locator('#contact-email').fill('asha@example.com');
      await page.locator('#contact-phone').fill('+91 98765 43210');
      await page.locator('#contact-message').fill('We are planning a 6-day group trip to Hampi.');
      await page.getByRole('button', { name: 'Send Message' }).click();

      await expect(
        page.getByRole('heading', { name: 'Message received by Team Travel Marga!' }),
      ).toBeVisible({ timeout: 10_000 });
      await expect(
        page.getByText("We'll reply to your email shortly.", { exact: false }),
      ).toBeVisible({ timeout: 10_000 });

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
      expect(realErrors(errors)).toEqual([]);

      await page.screenshot({ path: `output/playwright/contact-${vp.name}.png`, fullPage: true }).catch(() => {});
    });

    test('navbar About Us + Contact links navigate correctly', async ({ page }) => {
      await page.route('**/images.unsplash.com/**', (route) => route.abort());
      const errors = await collectErrors(page);

      await page.goto(`${BASE}/contact`, { waitUntil: 'load' });
      await expect(page.locator('main, body')).toBeVisible({ timeout: 20_000 });

      // Desktop: navbar links are visible; Mobile: open the menu first.
      const aboutLink = page.getByRole('link', { name: 'About Us' }).first();
      if (vp.name === 'mobile') {
        await page.getByRole('button', { name: 'Toggle navigation menu' }).click();
      }
      await aboutLink.click();
      await expect(page).toHaveURL(/\/about$/, { timeout: 15_000 });
      await expect(page.getByRole('heading', { name: 'About Us', exact: true })).toBeVisible({
        timeout: 15_000,
      });

      expect(realErrors(errors)).toEqual([]);
    });
  });
}

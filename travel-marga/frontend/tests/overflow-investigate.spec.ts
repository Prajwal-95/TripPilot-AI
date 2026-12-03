import { test, expect } from '@playwright/test';

test.describe('Mobile Horizontal Overflow Investigation', () => {
  test('identify overflow source on 390x844', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/login');
    await page.locator('input#email:visible').fill('testuser2@example.com');
    await page.locator('input#password:visible').fill('TestPass123!');
    await page.locator('button[type="submit"]:visible').first().click();
    await page.waitForURL(/.*\/dashboard/, { timeout: 10000 });

    const overflowInfo = await page.evaluate(() => {
      const vw = window.innerWidth;
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
      const overflowing: string[] = [];
      let node: Element | null;
      while ((node = walker.nextNode() as Element | null)) {
        const rect = node.getBoundingClientRect();
        if (rect.width > vw + 1 || rect.right > vw + 1 || rect.left < -1) {
          overflowing.push(`${node.tagName}.${(node.className || '').slice(0, 60)} w=${Math.round(rect.width)} l=${Math.round(rect.left)} r=${Math.round(rect.right)}`);
        }
      }
      return { viewportWidth: vw, bodyScrollWidth: document.body.scrollWidth, documentElementScrollWidth: document.documentElement.scrollWidth, overflowing };
    });

    console.log('\n=== OVERFLOW INVESTIGATION (390x844) ===');
    console.log(`Viewport width: ${overflowInfo.viewportWidth}`);
    console.log(`Body scroll width: ${overflowInfo.bodyScrollWidth}`);
    console.log(`DocumentElement scroll width: ${overflowInfo.documentElementScrollWidth}`);
    console.log(`Overflowing elements (first 15):`);
    overflowInfo.overflowing.slice(0, 15).forEach(e => console.log(`  ${e}`));
  });

  test('identify overflow source on 320x700', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto('/login');
    await page.locator('input#email:visible').fill('testuser2@example.com');
    await page.locator('input#password:visible').fill('TestPass123!');
    await page.locator('button[type="submit"]:visible').first().click();
    await page.waitForURL(/.*\/dashboard/, { timeout: 10000 });

    const overflowInfo = await page.evaluate(() => {
      const vw = window.innerWidth;
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
      const overflowing: string[] = [];
      let node: Element | null;
      while ((node = walker.nextNode() as Element | null)) {
        const rect = node.getBoundingClientRect();
        if (rect.width > vw + 1 || rect.right > vw + 1 || rect.left < -1) {
          overflowing.push(`${node.tagName}.${(node.className || '').slice(0, 60)} w=${Math.round(rect.width)} l=${Math.round(rect.left)} r=${Math.round(rect.right)}`);
        }
      }
      return { viewportWidth: vw, bodyScrollWidth: document.body.scrollWidth, documentElementScrollWidth: document.documentElement.scrollWidth, overflowing };
    });

    console.log('\n=== OVERFLOW INVESTIGATION (320x700) ===');
    console.log(`Viewport width: ${overflowInfo.viewportWidth}`);
    console.log(`Body scroll width: ${overflowInfo.bodyScrollWidth}`);
    console.log(`DocumentElement scroll width: ${overflowInfo.documentElementScrollWidth}`);
    console.log(`Overflowing elements (first 15):`);
    overflowInfo.overflowing.slice(0, 15).forEach(e => console.log(`  ${e}`));
  });
});

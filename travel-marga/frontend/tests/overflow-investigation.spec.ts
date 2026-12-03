import { test, expect } from '@playwright/test';

test.describe('Mobile Overflow Investigation', () => {
  test('identify overflow source on 320x700', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto('/login');
    await page.locator('input#email').filter({ visible: true }).first().fill('testuser2@example.com');
    await page.locator('input#password').filter({ visible: true }).first().fill('TestPass123!');
    await page.locator('button[type="submit"]').filter({ visible: true }).first().click();
    await page.waitForURL(/.*\/dashboard/, { timeout: 10000 });

    // Find elements wider than viewport
    const overflowInfo = await page.evaluate(() => {
      const vw = window.innerWidth;
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
      const overflowing: string[] = [];
      let node: Element | null;
      while ((node = walker.nextNode() as Element | null)) {
        const rect = node.getBoundingClientRect();
        if (rect.width > vw + 1) {
          overflowing.push(`${node.tagName}.${node.className} width=${rect.width} left=${rect.left} right=${rect.right}`);
        }
      }
      return { viewportWidth: vw, bodyScrollWidth: document.body.scrollWidth, overflowing };
    });

    console.log('\n=== OVERFLOW INVESTIGATION (320x700) ===');
    console.log(`Viewport width: ${overflowInfo.viewportWidth}`);
    console.log(`Body scroll width: ${overflowInfo.bodyScrollWidth}`);
    console.log(`Overflowing elements: ${JSON.stringify(overflowInfo.overflowing.slice(0, 10), null, 2)}`);
  });

  test('identify overflow source on 390x844', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/login');
    await page.locator('input#email').filter({ visible: true }).first().fill('testuser2@example.com');
    await page.locator('input#password').filter({ visible: true }).first().fill('TestPass123!');
    await page.locator('button[type="submit"]').filter({ visible: true }).first().click();
    await page.waitForURL(/.*\/dashboard/, { timeout: 10000 });

    const overflowInfo = await page.evaluate(() => {
      const vw = window.innerWidth;
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
      const overflowing: string[] = [];
      let node: Element | null;
      while ((node = walker.nextNode() as Element | null)) {
        const rect = node.getBoundingClientRect();
        if (rect.width > vw + 1) {
          overflowing.push(`${node.tagName}.${node.className} width=${rect.width} left=${rect.left} right=${rect.right}`);
        }
      }
      return { viewportWidth: vw, bodyScrollWidth: document.body.scrollWidth, overflowing };
    });

    console.log('\n=== OVERFLOW INVESTIGATION (390x844) ===');
    console.log(`Viewport width: ${overflowInfo.viewportWidth}`);
    console.log(`Body scroll width: ${overflowInfo.bodyScrollWidth}`);
    console.log(`Overflowing elements: ${JSON.stringify(overflowInfo.overflowing.slice(0, 10), null, 2)}`);
  });
});

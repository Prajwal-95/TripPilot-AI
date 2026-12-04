#!/usr/bin/env node
/**
 * Quick manual QA verification — Safety Preferences & Private Trip Group Chat.
 *
 * Drives TWO independent browser profiles (Host vs Applicant) against a LIVE
 * app (real backend + Supabase) and prints a PASS/FAIL checkpoint per step.
 * Use this after applying `supabase/patch_group_chat.sql`.
 *
 * Prerequisites
 *   - Frontend running:  cd travel-marga/frontend && npm run dev   (port 3000)
 *   - Backend running:   cd travel-marga/backend  && uvicorn ...    (port 8000)
 *   - Two registered users (Host + Applicant) and at least one trip owned by
 *     the Host that has an itinerary (so the trip page header renders).
 *
 * Configuration (environment variables)
 *   BASE_URL            default http://localhost:3000
 *   HOST_EMAIL          default host@example.com
 *   HOST_PASSWORD       default HostPass123!
 *   APPLICANT_EMAIL     default applicant@example.com
 *   APPLICANT_PASSWORD  default ApplicantPass123!
 *
 * Run
 *   node scripts/manual-qa-group-chat.mjs
 *
 * Exit code 0 = every critical checkpoint passed, 1 = at least one failed.
 */

import { chromium } from 'playwright';

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const HOST = {
  email: process.env.HOST_EMAIL || 'host@example.com',
  password: process.env.HOST_PASSWORD || 'HostPass123!',
};
const APPLICANT = {
  email: process.env.APPLICANT_EMAIL || 'applicant@example.com',
  password: process.env.APPLICANT_PASSWORD || 'ApplicantPass123!',
};

const results = [];
let browser;

function log(ok, name, detail = '') {
  results.push({ ok, name });
  const tag = ok ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m';
  console.log(`${tag}  ${name}${detail ? `  \x1b[2m(${detail})\x1b[0m` : ''}`);
}

async function check(name, fn) {
  try {
    await fn();
    log(true, name);
    return true;
  } catch (err) {
    log(false, name, err?.message?.split('\n')[0]);
    return false;
  }
}

async function login(page, creds) {
  await page.goto(`${BASE_URL}/login`);
  await page.locator('input#email').filter({ visible: true }).first().fill(creds.email);
  await page.locator('input#password').filter({ visible: true }).first().fill(creds.password);
  await page.locator('button[type="submit"]').filter({ visible: true }).first().click();
  await page.waitForURL(/\/dashboard/, { timeout: 20000 });
}

async function main() {
  browser = await chromium.launch({ headless: false });
  const hostCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const appCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const host = await hostCtx.newPage();
  const applicant = await appCtx.newPage();

  console.log(`\n=== Manual QA: Safety Preferences & Private Group Chat ===`);
  console.log(`App: ${BASE_URL}\n`);

  // ---- 0. Login both profiles -------------------------------------------
  const hostLoggedIn = await check('Host logs in', () => login(host, HOST));
  const appLoggedIn = await check('Applicant logs in (separate profile)', () => login(applicant, APPLICANT));
  if (!hostLoggedIn || !appLoggedIn) {
    console.log('\nAborting: login failed. Verify credentials / that the app is running.');
    return finish();
  }

  // ---- 1. Host shares a "Ladies Only" trip ------------------------------
  let tripId = null;
  let tripTitle = null;
  await host.goto(`${BASE_URL}/community`);
  await host.getByRole('heading', { name: 'Community Chat' }).waitFor({ timeout: 15000 });

  await check('Host opens "Share My Trip" picker', async () => {
    await host.getByRole('button', { name: /Share My Trip/ }).first().click();
    await host.locator('div.absolute').getByText(/./).first().waitFor({ timeout: 5000 });
  });

  // Pick the first available trip in the dropdown.
  await check('Host selects a trip to share', async () => {
    const option = host.locator('div.absolute.top-full button').first();
    await option.waitFor({ timeout: 5000 });
    tripTitle = (await option.innerText()).trim();
    await option.click();
  });

  if (tripTitle) {
    await check('Host chooses "Ladies Only" safety preference', async () => {
      const group = host.getByRole('radiogroup', { name: 'Group preference' });
      await group.getByRole('radio', { name: 'Ladies Only' }).click();
    });
    await check('Host posts the trip invite', async () => {
      await host.locator('textarea').first().fill('Ladies-only Kyoto escape — join us!');
      await host.getByRole('button', { name: /^Post/ }).first().click();
    });
    await check('Invite card shows the "Ladies Only" safety badge', async () => {
      const card = host.locator('div.glass-card', { hasText: tripTitle }).first();
      await card.getByText('Ladies Only').first().waitFor({ timeout: 8000 });
      const href = await card.getByRole('link', { name: /Preview trip/ }).getAttribute('href');
      tripId = href?.split('/trips/')[1] || null;
    });
  }

  // ---- 2. Applicant applies from the community invite -------------------
  await applicant.goto(`${BASE_URL}/community`);
  await applicant.getByRole('heading', { name: 'Community Chat' }).waitFor({ timeout: 15000 });

  await check('Applicant sees the invite and opens Apply dialog', async () => {
    const card = applicant.locator('div.glass-card', { hasText: tripTitle || 'Ladies' }).first();
    await card.getByRole('button', { name: /Apply to Join/ }).first().click();
    await applicant.getByRole('dialog', { name: 'Apply to Join' }).waitFor({ timeout: 8000 });
  });
  await check('Apply dialog shows the restricted-trip safety badge', async () => {
    const dialog = applicant.getByRole('dialog', { name: 'Apply to Join' });
    await dialog.getByText('This trip is restricted to:').waitFor({ timeout: 5000 });
    await dialog.getByText('Ladies Only').waitFor({ timeout: 5000 });
  });
  await check('Applicant submits the application', async () => {
    const dialog = applicant.getByRole('dialog', { name: 'Apply to Join' });
    await dialog.locator('textarea').first().fill('Experienced solo traveler, would love to join.');
    await dialog.getByRole('button', { name: /Send Application/ }).click();
  });

  // ---- 3. Host opens the private group chat -----------------------------
  if (tripId) {
    await host.goto(`${BASE_URL}/trips/${tripId}`);
    await host.locator('h1').first().waitFor({ timeout: 15000 });
    await check('Host can open the private Group Chat drawer', async () => {
      await host.getByRole('button', { name: 'Open trip group chat' }).click();
      await host.getByRole('dialog', { name: 'Trip group chat' }).waitFor({ timeout: 8000 });
    });
    await check('Privacy banner + member chips (host crown) are visible', async () => {
      const drawer = host.getByRole('dialog', { name: 'Trip group chat' });
      await drawer.getByText(/visible only to trip members/).waitFor({ timeout: 5000 });
      await drawer.locator('.lucide-crown').first().waitFor({ timeout: 5000 });
    });
    await check('Host sends a group message that renders in the list', async () => {
      const drawer = host.getByRole('dialog', { name: 'Trip group chat' });
      const msg = `QA hello ${Date.now()}`;
      await drawer.locator('textarea').fill(msg);
      await drawer.locator('textarea').press('Enter');
      await drawer.getByText(msg).waitFor({ timeout: 8000 });
    });

    // ---- 4. Applicant (non-member) is denied the chat -------------------
    await applicant.goto(`${BASE_URL}/trips/${tripId}`);
    await applicant.locator('h1').first().waitFor({ timeout: 15000 });
    await check('Non-member applicant does NOT see the Group Chat launcher', async () => {
      const launcher = applicant.getByRole('button', { name: 'Open trip group chat' });
      if (await launcher.count()) throw new Error('Group Chat launcher is visible to a non-member');
    });

    // ---- 5. Host accepts → applicant becomes a member with chat access ---
    await check('Host accepts the pending application', async () => {
      const accept = host.getByRole('button', { name: /^Accept/ }).first();
      await accept.waitFor({ timeout: 8000 });
      await accept.click();
      host.once('dialog', (d) => d.accept()); // accept the success alert
    });
    await applicant.reload();
    await applicant.locator('h1').first().waitFor({ timeout: 15000 });
    await check('Accepted applicant now sees the Group Chat', async () => {
      await applicant.getByRole('button', { name: 'Open trip group chat' }).waitFor({ timeout: 10000 });
    });
  } else {
    log(false, 'Trip id resolved from invite (skipping chat steps)');
  }

  return finish();
}

function finish() {
  const failed = results.filter((r) => !r.ok);
  console.log(`\n=== Summary: ${results.length - failed.length}/${results.length} checkpoints passed ===`);
  if (failed.length) {
    console.log('Failed checkpoints:');
    failed.forEach((f) => console.log(`  - ${f.name}`));
  }
  if (browser) browser.close().catch(() => {});
  process.exit(failed.length ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal:', err);
  finish();
});
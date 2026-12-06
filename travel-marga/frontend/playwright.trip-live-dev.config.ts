import { defineConfig, devices } from '@playwright/test';

// Verifies the ALREADY-RUNNING dev server on :3001 (no webServer boot, so it
// exercises the live `next dev` .next cache directly).
export default defineConfig({
  testDir: './tests',
  testMatch: 'trip-live-dev.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:3001',
    trace: 'off',
    screenshot: 'only-on-failure',
    navigationTimeout: 90_000,
    actionTimeout: 30_000,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
  ],
});
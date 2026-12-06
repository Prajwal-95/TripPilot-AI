#!/usr/bin/env node
/**
 * Cross-platform Next.js runner that pins the build/start output directory to
 * `.next-build` so it can NEVER clobber the `.next` cache used by a live
 * `next dev` server.
 *
 * Usage:
 *   node scripts/next.js build      # -> NEXT_BUILD_DIR=.next-build next build
 *   node scripts/next.js start -p 3100
 *
 * `NEXT_BUILD_DIR` is respected if already set, so CI can override it.
 * Works identically on Windows (PowerShell/cmd) and Linux/macOS because the
 * env var is set in-process rather than via shell-specific syntax.
 */
const { spawnSync } = require('child_process');

process.env.NEXT_BUILD_DIR = process.env.NEXT_BUILD_DIR || '.next-build';

const args = process.argv.slice(2);
const isWindows = process.platform === 'win32';

const result = spawnSync('npx', ['next', ...args], {
  stdio: 'inherit',
  shell: isWindows,
  env: process.env,
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}
process.exit(result.status == null ? 1 : result.status);
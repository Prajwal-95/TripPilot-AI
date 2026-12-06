const { PHASE_DEVELOPMENT_SERVER } = require('next/constants');

/** @type {import('next').NextConfig} */
const baseConfig = {
  reactStrictMode: true,
  // Keep production build output in a SEPARATE directory from the live
  // `next dev` cache. `next dev` always uses `.next`; `npm run build` /
  // `next start` use `.next-build` (via NEXT_BUILD_DIR). This guarantees a
  // production build or Playwright run can never overwrite the `.next`
  // directory a running dev server depends on (which previously caused
  // "Runtime TypeError: __webpack_modules__[moduleId] is not a function").
  distDir: process.env.NEXT_BUILD_DIR || '.next',
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
};

module.exports = (phase) => {
  const config = { ...baseConfig };

  // Disable webpack's persistent filesystem cache in `next dev` only.
  // On Windows the `.next/cache/webpack/*.pack.gz` files can be evicted
  // mid-run (antivirus, temp cleanup, or a concurrent `next build`), which
  // otherwise crashes the dev server with a fatal unhandledRejection ENOENT.
  // Production builds (PHASE_PRODUCTION_BUILD) keep the cache enabled.
  if (phase === PHASE_DEVELOPMENT_SERVER) {
    config.webpack = (webpackConfig) => {
      webpackConfig.cache = false;
      return webpackConfig;
    };
  }

  return config;
};
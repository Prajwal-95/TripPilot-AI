const { PHASE_DEVELOPMENT_SERVER } = require('next/constants');

/** @type {import('next').NextConfig} */
const baseConfig = {
  reactStrictMode: true,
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
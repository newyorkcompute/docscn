import { composePlugins, withNx } from '@nx/next';

const isProduction = process.env.NODE_ENV === 'production';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=()',
  },
  {
    key: 'Content-Security-Policy',
    value:
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'",
  },
];

if (isProduction) {
  securityHeaders.push({
    key: 'Strict-Transport-Security',
    value: 'max-age=31536000; includeSubDomains',
  });
}

/**
 * @type {import('@nx/next/plugins/with-nx').WithNxOptions}
 **/
const nextConfig = {
  output: 'standalone',
  nx: {},
  turbopack: {
    rules: { '*.html': { type: 'text' } },
  },
  // Stops `next dev` from writing AGENTS.md into the working tree.
  agentRules: false,
  experimental: { agentUpgrade: false },
  async headers() {
    return [
      {
        // /artifact-frame renders published HTML and sets its own CSP.
        source: '/((?!artifact-frame$).*)',
        headers: securityHeaders,
      },
    ];
  },
};

export default composePlugins(withNx)(nextConfig);

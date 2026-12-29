import { composePlugins, withNx } from '@nx/next';

const isProduction = process.env.NODE_ENV === 'production';

const contentSecurityPolicy =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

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
    value: contentSecurityPolicy,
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
    rules: { '*.html': { type: 'text' }, '*.md': { type: 'text' } },
  },
  // Stops `next dev` from writing AGENTS.md into the working tree.
  agentRules: false,
  experimental: { agentUpgrade: false },
  async headers() {
    return [
      {
        // These serve published content and set their own CSP.
        source: '/((?!artifact-frame$|site-files/).*)',
        headers: securityHeaders,
      },
      {
        // Markdown pages may embed images from other websites, such as badges.
        source: '/sites/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: `${contentSecurityPolicy}; img-src 'self' https: data:`,
          },
        ],
      },
    ];
  },
};

export default composePlugins(withNx)(nextConfig);

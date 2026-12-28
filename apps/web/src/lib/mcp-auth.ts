import { cimd } from '@better-auth/cimd';
import { fetchClientMetadataResource } from '@better-auth/cimd/node';
import { mcp } from '@better-auth/mcp';
import { jwt } from 'better-auth/plugins/jwt';
import { getRequestScope } from '@docscn/config';
import { isDatabaseConfigured } from '@docscn/db';
import { getAppOrigin } from './app-origin';

const oneHourInSeconds = 60 * 60;

/** Lets an app do everything the MCP tools offer. There is no finer choice. */
export const mcpScope = 'docscn';

export function getMcpUrl() {
  return new URL('/mcp', getAppOrigin()).toString();
}

/**
 * OAuth forbids plain HTTP except on this machine, and needs the database. An
 * instance without either still serves `/mcp` to clients with an API key.
 */
export function isMcpSignInEnabled() {
  const { protocol, hostname } = new URL(getMcpUrl());

  return (
    isDatabaseConfigured() &&
    (protocol === 'https:' || ['localhost', '127.0.0.1'].includes(hostname))
  );
}

export function getMcpAuthPlugins() {
  if (!isMcpSignInEnabled()) {
    return [];
  }

  // Cloudflare Workers cannot check where a client's metadata address leads
  // before fetching it, so clients register there instead.
  const canFetchClientMetadata = !getRequestScope();

  return [
    jwt({ disableSettingJwtHeader: true }),
    mcp({
      resource: getMcpUrl(),
      loginPage: '/sign-in',
      consentPage: '/oauth/consent',
      signup: { page: '/sign-up' },
      scopes: [mcpScope, 'offline_access'],
      grantTypes: ['authorization_code', 'refresh_token'],
      // Older clients can only register themselves. Registering gives no access:
      // that takes a signed-in user's consent.
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      clientRegistrationDefaultApplicationType: 'infer',
      // Both can save a client before anyone signs in, so an address may only
      // add a few.
      rateLimit: {
        register: { window: oneHourInSeconds, max: 20 },
        authorize: { window: oneHourInSeconds, max: 60 },
      },
      // Nobody manages clients by hand.
      clientPrivileges: () => false,
    }),
    ...(canFetchClientMetadata
      ? [
          cimd({
            fetchClientMetadataResource,
            metadataProfile: 'mcp-2026-07-28',
          }),
        ]
      : []),
  ];
}

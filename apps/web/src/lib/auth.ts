import { getRequestScope, type RequestScope } from '@docscn/config';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { nextCookies } from 'better-auth/next-js';
import {
  account,
  getDb,
  isDatabaseConfigured,
  revokeAllApiAccess,
  jwks,
  oauthAccessToken,
  oauthClient,
  oauthClientAssertion,
  oauthClientResource,
  oauthConsent,
  oauthRefreshToken,
  oauthResource,
  session,
  user,
  verification,
} from '@docscn/db';
import { getAppOrigin } from './app-origin';
import {
  canSendEmail,
  sendPasswordResetEmail,
  sendVerificationEmail,
} from './mailer';
import { getMcpAuthPlugins } from './mcp-auth';
import { authRateLimitStorage } from './rate-limit';
import { getSocialAuthOptions } from './social-sign-in';

const localDevSecret =
  'docscn-local-development-secret-change-before-production';

const buildTimePlaceholderSecret =
  'docscn-ephemeral-next-build-secret-not-for-runtime';

/** Anyone can read these in the repository and forge a session with them. */
const publicSecrets = [
  localDevSecret,
  'replace-with-at-least-32-random-characters',
  'replace-with-a-long-random-secret',
];

function resolveAuthSecret() {
  const secret = process.env['BETTER_AUTH_SECRET']?.trim();

  if (secret) {
    if (
      process.env.NODE_ENV === 'production' &&
      publicSecrets.includes(secret)
    ) {
      throw new Error(
        'BETTER_AUTH_SECRET is an example value from the docscn repository. Set your own, for example with: openssl rand -base64 48',
      );
    }

    return secret;
  }

  if (process.env.NODE_ENV !== 'production') {
    return localDevSecret;
  }

  // `next build` runs with NODE_ENV=production before runtime env is available.
  if (process.env['NEXT_PHASE'] === 'phase-production-build') {
    return buildTimePlaceholderSecret;
  }

  throw new Error(
    'BETTER_AUTH_SECRET is required in production. Set a long random value before starting the app.',
  );
}

function createAuth() {
  // Browsers drop `Secure` cookies on plain HTTP, such as a self-hosted instance
  // on a local network.
  const useSecureCookies =
    process.env.NODE_ENV === 'production' &&
    !getAppOrigin().startsWith('http://');

  return betterAuth({
    baseURL: getAppOrigin(),
    secret: resolveAuthSecret(),
    advanced: {
      defaultCookieAttributes: {
        secure: useSecureCookies,
        sameSite: 'lax',
      },
    },
    database: isDatabaseConfigured()
      ? drizzleAdapter(getDb(), {
          provider: 'pg',
          schema: {
            user,
            session,
            account,
            verification,
            jwks,
            oauthAccessToken,
            oauthClient,
            oauthClientAssertion,
            oauthClientResource,
            oauthConsent,
            oauthRefreshToken,
            oauthResource,
          },
        })
      : undefined,
    rateLimit: {
      customStorage: authRateLimitStorage,
      // Every account comes with its own storage.
      customRules: { '/sign-up/email': { window: 60 * 60, max: 20 } },
    },
    ...getSocialAuthOptions(),
    onAPIError: {
      errorURL: new URL('/sign-in', getAppOrigin()).toString(),
    },
    emailAndPassword: {
      enabled: true,
      // Without email, Better Auth rejects the request instead of claiming that
      // a link is on its way.
      sendResetPassword: canSendEmail()
        ? ({ user: recipient, token }) =>
            sendPasswordResetEmail({ to: recipient.email, token })
        : undefined,
      revokeSessionsOnPasswordReset: true,
      onPasswordReset: ({ user: owner }) => revokeAllApiAccess(owner.id),
    },
    emailVerification: {
      sendOnSignUp: true,
      sendVerificationEmail: ({ user: recipient, token }) =>
        sendVerificationEmail({ to: recipient.email, token }),
    },
    // Hands out session tokens as JWTs, which nothing here needs.
    disabledPaths: ['/token'],
    plugins: [...getMcpAuthPlugins(), nextCookies()],
  });
}

type Auth = ReturnType<typeof createAuth>;

let sharedAuth: Auth | undefined;
const requestAuths = new WeakMap<RequestScope, Auth>();

export function getAuth() {
  const scope = getRequestScope();

  if (!scope) {
    return (sharedAuth ??= createAuth());
  }

  let auth = requestAuths.get(scope);

  if (!auth) {
    auth = createAuth();
    requestAuths.set(scope, auth);
  }

  return auth;
}

export type AuthSession = Auth['$Infer']['Session'];

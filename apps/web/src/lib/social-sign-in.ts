import type { BetterAuthOptions } from 'better-auth';

const providers = [
  {
    id: 'github',
    name: 'GitHub',
    clientIdKey: 'GITHUB_CLIENT_ID',
    clientSecretKey: 'GITHUB_CLIENT_SECRET',
  },
  {
    id: 'google',
    name: 'Google',
    clientIdKey: 'GOOGLE_CLIENT_ID',
    clientSecretKey: 'GOOGLE_CLIENT_SECRET',
  },
] as const;

export type SocialProviderId = (typeof providers)[number]['id'];

export interface SocialProvider {
  id: SocialProviderId;
  name: string;
}

function readCredentials(provider: (typeof providers)[number]) {
  const clientId = process.env[provider.clientIdKey]?.trim();
  const clientSecret = process.env[provider.clientSecretKey]?.trim();

  return clientId && clientSecret ? { clientId, clientSecret } : undefined;
}

/** Providers are optional: one without both credentials is not offered. */
export function getEnabledSocialProviders(): SocialProvider[] {
  return providers
    .filter((provider) => readCredentials(provider))
    .map(({ id, name }) => ({ id, name }));
}

/**
 * Private shares trust a verified account email, so a provider identity is
 * only accepted with an email that the provider has verified. Better Auth also
 * refuses to link a provider to an existing account whose own email is
 * unverified, because someone else may have registered that address. The
 * account holder can still connect the provider from settings while signed in.
 */
export function getSocialAuthOptions() {
  return {
    socialProviders: Object.fromEntries(
      providers.flatMap((provider) => {
        const credentials = readCredentials(provider);
        return credentials ? [[provider.id, credentials]] : [];
      }),
    ),
    account: {
      encryptOAuthTokens: true,
    },
    user: {
      validateUserInfo: ({ user, source }) => {
        // Returning users are matched by provider account id, not by email.
        if (
          source.method === 'oauth' &&
          source.action !== 'sign-in' &&
          !user.emailVerified
        ) {
          return { error: 'email_not_verified' };
        }
        return undefined;
      },
    },
    databaseHooks: {
      account: {
        create: {
          // A provider account is only ever stored after the provider verified
          // the same email as the user's, which proves that they own it.
          after: async (account, context) => {
            if (account.providerId !== 'credential') {
              await context?.context.internalAdapter.updateUser(
                account.userId,
                { emailVerified: true },
              );
            }
          },
        },
      },
    },
  } satisfies BetterAuthOptions;
}

export function getSocialSignInErrorMessage(code?: string) {
  switch (code) {
    case undefined:
    case '':
      return undefined;
    case 'access_denied':
      return 'Sign-in was cancelled.';
    case 'account_not_linked':
      return 'An account with this email already exists. Sign in with your password, then connect the provider in Settings.';
    case 'account_already_linked_to_different_user':
      return 'That account is already connected to another docscn user.';
    case 'email_does_not_match':
      return 'That account uses a different email from your docscn account.';
    case 'email_not_found':
    case 'email_not_verified':
    case 'unable_to_link_account':
      return 'The provider did not share a verified email. Verify your email with the provider, then try again.';
    default:
      return 'Could not finish signing in. Please try again.';
  }
}

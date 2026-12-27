import { verifyApiKey } from '@docscn/db';
import type { ActorRole } from '@docscn/sdk';
import { getVerifiedEmail } from './email-verification';
import { isString } from './payload';
import { getRequestSession } from './session';

export interface RequestPrincipal {
  userId: string;
  /** The account name, or the key's own name for an API key. */
  name?: string;
  accountName?: string;
  email?: string;
  /** Set only when the email may be used to match artifact shares. */
  verifiedEmail?: string;
  apiKeyId?: string;
  kind: 'session' | 'api-key';
}

function getBearerToken(request: Request) {
  const authorization = request.headers.get('authorization');

  if (!authorization) {
    return undefined;
  }

  const [scheme, token] = authorization.split(/\s+/, 2);

  return scheme?.toLowerCase() === 'bearer' && token ? token : undefined;
}

export async function getRequestPrincipal(
  request: Request,
): Promise<RequestPrincipal | undefined> {
  const bearerToken = getBearerToken(request);

  if (bearerToken) {
    const principal = await verifyApiKey(bearerToken);

    return principal
      ? {
          userId: principal.userId,
          name: principal.name,
          accountName: principal.userName,
          email: principal.email,
          verifiedEmail: getVerifiedEmail(principal),
          apiKeyId: principal.apiKeyId,
          kind: 'api-key',
        }
      : undefined;
  }

  const session = await getRequestSession(request);

  return session
    ? {
        userId: session.user.id,
        name: session.user.name,
        accountName: session.user.name,
        email: session.user.email,
        verifiedEmail: getVerifiedEmail(session.user),
        kind: 'session',
      }
    : undefined;
}

export function hasBearerToken(request: Request) {
  return Boolean(getBearerToken(request));
}

/**
 * Who a comment is from. People always post under their account name, also with
 * an API key, so nobody can write as someone else. Only API keys can post as an
 * agent, under a name they choose. Returns undefined when that name is missing.
 */
export function getCommentAuthor(
  principal: RequestPrincipal,
  body: { authorName?: unknown; role?: unknown },
): { name: string; role: ActorRole } | undefined {
  if (principal.kind === 'session' || body.role === 'human') {
    return {
      name: principal.accountName?.trim() || 'Unnamed user',
      role: 'human',
    };
  }

  return isString(body.authorName)
    ? { name: body.authorName, role: 'agent' }
    : undefined;
}

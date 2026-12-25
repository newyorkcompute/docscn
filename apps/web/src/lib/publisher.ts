import { verifyApiKey } from '@docscn/db';
import type { ActorRole } from '@docscn/sdk';
import { getVerifiedEmail } from './email-verification';
import { isString } from './payload';
import { getRequestSession } from './session';

export interface RequestPrincipal {
  userId: string;
  name?: string;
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
 * Who a comment is from. Signed-in people always post under their account name,
 * and only API keys can post as an agent. Returns undefined when an API key
 * gives no name.
 */
export function getCommentAuthor(
  principal: RequestPrincipal,
  body: { authorName?: unknown; role?: unknown },
): { name: string; role: ActorRole } | undefined {
  if (principal.kind === 'session') {
    return { name: principal.name?.trim() || 'Unnamed user', role: 'human' };
  }

  return isString(body.authorName)
    ? { name: body.authorName, role: body.role === 'human' ? 'human' : 'agent' }
    : undefined;
}

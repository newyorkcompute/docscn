import { requireMcpAuth } from '@better-auth/mcp';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { findConnectedAppUser } from '@docscn/db';
import { createHostedDocscnMcpServer } from '@docscn/mcp/server';
import { getAppOrigin } from '../../lib/app-origin';
import { getAuth } from '../../lib/auth';
import { getVerifiedEmail } from '../../lib/email-verification';
import { fetchInternalApi } from '../../lib/internal-api';
import { getMcpUrl, isMcpSignInEnabled, mcpScope } from '../../lib/mcp-auth';
import {
  getRequestPrincipal,
  hasBearerToken,
  type RequestPrincipal,
} from '../../lib/publisher';
import { htmlJsonMaxBytes, readJson } from '../../lib/request-body';

/**
 * `offline_access` is not needed to call this server, but clients built on the
 * official SDK only ask for what is listed here. Without it they would have to
 * send people through sign-in again every hour.
 */
const challengeScopes = [mcpScope, 'offline_access'];

function errorResponse(status: number, message: string, headers?: HeadersInit) {
  return Response.json(
    { jsonrpc: '2.0', error: { code: -32000, message }, id: null },
    { status, headers },
  );
}

function unauthorized() {
  return errorResponse(401, 'Pass a docscn API key as a bearer token.', {
    'www-authenticate': 'Bearer',
  });
}

/** Each call in a batch can return a whole page. */
const maxBatchSize = 10;

/** Every request stands alone, so any server can answer it. */
async function serveMcp(request: Request, principal: RequestPrincipal) {
  const parsedBody = await readJson(request, htmlJsonMaxBytes);

  if (!parsedBody) {
    return errorResponse(400, 'The body must be JSON and 8 MB or smaller.');
  }

  if (Array.isArray(parsedBody) && parsedBody.length > maxBatchSize) {
    return errorResponse(400, `Send up to ${maxBatchSize} messages at once.`);
  }

  const server = createHostedDocscnMcpServer({
    baseUrl: new URL(getAppOrigin()).origin,
    fetchAsUser: (url, init) => fetchInternalApi(url, init, principal),
  });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  await server.connect(transport);

  return transport.handleRequest(request, { parsedBody });
}

export async function POST(request: Request) {
  // Browser cookies are ignored here, so another website cannot use them.
  const keyPrincipal = hasBearerToken(request)
    ? await getRequestPrincipal(request)
    : undefined;

  if (keyPrincipal) {
    return serveMcp(request, keyPrincipal);
  }

  if (!isMcpSignInEnabled()) {
    return unauthorized();
  }

  const respond = requireMcpAuth(
    getAuth(),
    async (_request, claims) => {
      const userId = String(claims.sub);
      const user = await findConnectedAppUser({
        userId,
        clientId: String(claims.azp),
        tokenIssuedAt: new Date((claims.iat ?? 0) * 1000),
      });

      if (!user) {
        return errorResponse(401, 'This app was disconnected. Sign in again.', {
          'www-authenticate': `Bearer error="invalid_token", resource_metadata="${new URL('/.well-known/oauth-protected-resource/mcp', getMcpUrl())}", scope="${challengeScopes.join(' ')}"`,
        });
      }

      return serveMcp(request, {
        userId,
        name: user.name,
        accountName: user.name,
        email: user.email,
        verifiedEmail: getVerifiedEmail(user),
        kind: 'oauth',
      });
    },
    { resource: getMcpUrl(), requiredScopes: [mcpScope], challengeScopes },
  );

  return respond(request);
}

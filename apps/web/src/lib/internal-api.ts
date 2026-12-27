import * as artifact from '../app/api/artifacts/[artifactId]/route';
import * as artifactFeedback from '../app/api/artifacts/[artifactId]/feedback/route';
import * as artifactRevisions from '../app/api/artifacts/[artifactId]/revisions/route';
import * as artifactShares from '../app/api/artifacts/[artifactId]/shares/route';
import * as artifactThreads from '../app/api/artifacts/[artifactId]/threads/route';
import * as artifacts from '../app/api/artifacts/route';
import * as handoffClaim from '../app/api/handoffs/[handoffId]/claim/route';
import * as handoff from '../app/api/handoffs/[handoffId]/route';
import * as handoffs from '../app/api/handoffs/route';
import * as me from '../app/api/me/route';
import * as reviewThreadComments from '../app/api/review-threads/[threadId]/comments/route';
import * as reviewThread from '../app/api/review-threads/[threadId]/route';
import { setRequestPrincipal, type RequestPrincipal } from './publisher';

type Handler = (
  request: Request,
  // Each route names its own parameters.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  context: { params: Promise<any> },
) => Promise<Response>;

/** The routes that the MCP tools use. */
const routes: Array<[path: string, handlers: object]> = [
  ['/api/me', me],
  ['/api/artifacts', artifacts],
  ['/api/artifacts/:artifactId', artifact],
  ['/api/artifacts/:artifactId/feedback', artifactFeedback],
  ['/api/artifacts/:artifactId/revisions', artifactRevisions],
  ['/api/artifacts/:artifactId/shares', artifactShares],
  ['/api/artifacts/:artifactId/threads', artifactThreads],
  ['/api/handoffs', handoffs],
  ['/api/handoffs/:handoffId', handoff],
  ['/api/handoffs/:handoffId/claim', handoffClaim],
  ['/api/review-threads/:threadId', reviewThread],
  ['/api/review-threads/:threadId/comments', reviewThreadComments],
];

function matchPath(pattern: string, pathname: string) {
  const expected = pattern.split('/');
  const actual = pathname.split('/');
  const params: Record<string, string> = {};

  if (expected.length !== actual.length) {
    return undefined;
  }

  for (const [index, part] of expected.entries()) {
    if (part.startsWith(':')) {
      params[part.slice(1)] = decodeURIComponent(actual[index]);
    } else if (part !== actual[index]) {
      return undefined;
    }
  }

  return params;
}

/**
 * Calls a route of this app's API on behalf of a user, without going through
 * the network. The route applies the same checks as for any other request.
 */
export async function fetchInternalApi(
  url: string,
  init: RequestInit,
  principal: RequestPrincipal,
): Promise<Response> {
  const request = new Request(url, init);
  const { pathname } = new URL(url);

  for (const [pattern, handlers] of routes) {
    const params = matchPath(pattern, pathname);
    const handler = (handlers as Record<string, Handler | undefined>)[
      request.method
    ];

    if (params && handler) {
      setRequestPrincipal(request, principal);
      return handler(request, { params: Promise.resolve(params) });
    }
  }

  return Response.json({ error: 'Not found.' }, { status: 404 });
}

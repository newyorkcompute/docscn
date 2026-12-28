import { toNextJsHandler } from 'better-auth/next-js';
import { getAuth } from '../../../../lib/auth';
import { getClientIp } from '../../../../lib/rate-limit';
import { readBody } from '../../../../lib/request-body';

const authBodyMaxBytes = 64 * 1024;

const handlers = toNextJsHandler((request) => getAuth().handler(request));

/**
 * Better Auth ignores a header with several addresses and then counts everyone
 * together, so pass on only the one our own limits use.
 */
function withClientIp(request: Request) {
  const headers = new Headers(request.headers);
  headers.set('x-forwarded-for', getClientIp(request));
  return headers;
}

export function GET(request: Request) {
  return handlers.GET(
    new Request(request.url, { headers: withClientIp(request) }),
  );
}

export async function POST(request: Request) {
  const body = await readBody(request, authBodyMaxBytes);

  return body
    ? handlers.POST(
        new Request(request.url, {
          method: 'POST',
          headers: withClientIp(request),
          body: body.length ? body : undefined,
        }),
      )
    : Response.json({ message: 'Request body too large.' }, { status: 413 });
}

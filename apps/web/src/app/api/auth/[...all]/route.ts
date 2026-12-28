import { toNextJsHandler } from 'better-auth/next-js';
import { getAuth } from '../../../../lib/auth';
import { withClientIp } from '../../../../lib/rate-limit';
import { readBody } from '../../../../lib/request-body';

const authBodyMaxBytes = 64 * 1024;
/** Anyone can register an app, and docscn keeps what they send. */
const registrationMaxBytes = 8 * 1024;

const handlers = toNextJsHandler((request) => getAuth().handler(request));

export function GET(request: Request) {
  return handlers.GET(
    new Request(request.url, { headers: withClientIp(request) }),
  );
}

export async function POST(request: Request) {
  const isRegistration = new URL(request.url).pathname.includes(
    '/oauth2/register',
  );
  const body = await readBody(
    request,
    isRegistration ? registrationMaxBytes : authBodyMaxBytes,
  );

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

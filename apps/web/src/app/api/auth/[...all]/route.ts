import { toNextJsHandler } from 'better-auth/next-js';
import { getAuth } from '../../../../lib/auth';
import { readBody } from '../../../../lib/request-body';

const authBodyMaxBytes = 64 * 1024;

const handlers = toNextJsHandler((request) => getAuth().handler(request));

export const { GET } = handlers;

export async function POST(request: Request) {
  const body = await readBody(request, authBodyMaxBytes);

  return body
    ? handlers.POST(
        new Request(request.url, {
          method: 'POST',
          headers: request.headers,
          body: body.length ? body : undefined,
        }),
      )
    : Response.json({ message: 'Request body too large.' }, { status: 413 });
}

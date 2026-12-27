import { NextResponse } from 'next/server';
import { markNotificationsRead } from '@docscn/db';
import { getRequestPrincipal, hasBearerToken } from '../../../../lib/publisher';
import { readJson } from '../../../../lib/request-body';

export async function POST(request: Request) {
  const principal = await getRequestPrincipal(request);

  if (!principal) {
    return NextResponse.json(
      {
        error: hasBearerToken(request)
          ? 'Invalid API key.'
          : 'Sign in to update notifications.',
      },
      { status: 401 },
    );
  }

  const body = await readJson(request);
  const ids =
    Array.isArray(body?.ids) &&
    body.ids.every((id): id is string => typeof id === 'string')
      ? body.ids
      : undefined;
  const threadId =
    typeof body?.threadId === 'string' ? body.threadId : undefined;

  if (!ids && !threadId && body?.all !== true) {
    return NextResponse.json(
      { error: 'Send ids, a threadId, or all: true.' },
      { status: 400 },
    );
  }

  await markNotificationsRead({ userId: principal.userId, ids, threadId });

  return NextResponse.json({ ok: true });
}

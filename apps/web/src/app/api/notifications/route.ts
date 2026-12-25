import { NextResponse } from 'next/server';
import { countUnreadNotifications, listNotifications } from '@docscn/db';
import { getRequestPrincipal, hasBearerToken } from '../../../lib/publisher';

const maxLimit = 100;

export async function GET(request: Request) {
  const principal = await getRequestPrincipal(request);

  if (!principal) {
    return NextResponse.json(
      {
        error: hasBearerToken(request)
          ? 'Invalid API key.'
          : 'Sign in to read notifications.',
      },
      { status: 401 },
    );
  }

  const { searchParams } = new URL(request.url);
  const limit = Number(searchParams.get('limit') ?? 50);

  if (!Number.isInteger(limit) || limit < 0 || limit > maxLimit) {
    return NextResponse.json(
      { error: `limit must be between 0 and ${maxLimit}.` },
      { status: 400 },
    );
  }

  const [notifications, unreadCount] = await Promise.all([
    limit
      ? listNotifications(principal, {
          limit,
          unreadOnly: searchParams.get('unread') === 'true',
        })
      : [],
    countUnreadNotifications(principal),
  ]);

  return NextResponse.json({ notifications, unreadCount });
}

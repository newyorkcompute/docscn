import { NextResponse } from 'next/server';
import { updateNotificationPreferences } from '@docscn/db';
import { getRequestSession } from '../../../../lib/session';
import { readJson } from '../../../../lib/request-body';

export async function PATCH(request: Request) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json(
      { error: 'Sign in to change notification settings.' },
      { status: 401 },
    );
  }

  const body = await readJson(request);

  if (typeof body?.emailEnabled !== 'boolean') {
    return NextResponse.json(
      { error: 'emailEnabled must be true or false.' },
      { status: 400 },
    );
  }

  return NextResponse.json({
    preferences: await updateNotificationPreferences(session.user.id, {
      emailEnabled: body.emailEnabled,
    }),
  });
}

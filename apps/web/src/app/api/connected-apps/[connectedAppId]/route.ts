import { NextResponse } from 'next/server';
import { disconnectApp } from '@docscn/db';
import { getRequestSession } from '../../../../lib/session';

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ connectedAppId: string }> },
) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json(
      { error: 'Sign in to disconnect apps.' },
      { status: 401 },
    );
  }

  const { connectedAppId } = await params;

  if (!(await disconnectApp({ id: connectedAppId, userId: session.user.id }))) {
    return NextResponse.json(
      { error: 'Connected app not found.' },
      { status: 404 },
    );
  }

  return NextResponse.json({ ok: true });
}

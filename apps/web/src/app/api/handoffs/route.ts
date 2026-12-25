import { NextResponse } from 'next/server';
import { listActiveHandoffs } from '@docscn/db';
import { getRequestPrincipal, hasBearerToken } from '../../../lib/publisher';

export async function GET(request: Request) {
  const principal = await getRequestPrincipal(request);

  if (!principal) {
    return NextResponse.json(
      {
        error: hasBearerToken(request)
          ? 'Invalid API key.'
          : 'Sign in to list agent handoffs.',
      },
      { status: 401 },
    );
  }

  return NextResponse.json({
    handoffs: await listActiveHandoffs(principal.userId),
  });
}

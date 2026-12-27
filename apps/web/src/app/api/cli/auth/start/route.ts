import { NextResponse } from 'next/server';
import { createCliLoginRequest, isDatabaseConfigured } from '@docscn/db';
import { getClientIp, hitRateLimit } from '../../../../../lib/rate-limit';
import { getRequestOrigin } from '../../../../../lib/request-origin';

// Each start adds a database row, and nobody has to be signed in.
const cliStartLimit = 100;
const cliStartWindowMs = 10 * 60 * 1000;

export async function POST(request: Request) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        error:
          'CLI login requires DATABASE_URL. Run npm run setup:local, then restart the app with npm run dev:persistent.',
      },
      { status: 503 },
    );
  }

  if (
    await hitRateLimit(
      `cli-start:ip:${getClientIp(request)}`,
      cliStartLimit,
      cliStartWindowMs,
    )
  ) {
    return NextResponse.json(
      { error: 'CLI login rate limit reached. Try again later.' },
      { status: 429 },
    );
  }

  const loginRequest = await createCliLoginRequest();
  const verificationUrl = new URL('/cli/login', await getRequestOrigin());
  verificationUrl.searchParams.set('code', loginRequest.userCode);

  return NextResponse.json({
    ...loginRequest,
    verificationUrl: verificationUrl.toString(),
  });
}

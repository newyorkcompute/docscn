import { NextResponse } from 'next/server';
import { pollCliLoginRequest } from '@docscn/db';
import { getClientIp, hitRateLimit } from '../../../../../lib/rate-limit';

// The CLI polls every 2 seconds for the 10-minute life of a code, so one login
// makes about 300 requests. The IP limit leaves room for shared networks.
const cliPollLimitPerDevice = 360;
const cliPollLimitPerIp = 3000;
const cliPollWindowMs = 10 * 60 * 1000;

function isDeviceCode(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function rateLimited() {
  return NextResponse.json(
    { error: 'CLI login poll rate limit reached. Try again later.' },
    { status: 429 },
  );
}

export async function POST(request: Request) {
  if (
    hitRateLimit(
      `cli-poll:ip:${getClientIp(request)}`,
      cliPollLimitPerIp,
      cliPollWindowMs,
    )
  ) {
    return rateLimited();
  }

  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;

  if (!body || !isDeviceCode(body.deviceCode)) {
    return NextResponse.json(
      { error: 'Missing CLI device code.' },
      { status: 400 },
    );
  }

  if (
    hitRateLimit(
      `cli-poll:device:${body.deviceCode.slice(0, 128)}`,
      cliPollLimitPerDevice,
      cliPollWindowMs,
    )
  ) {
    return rateLimited();
  }

  const result = await pollCliLoginRequest(body.deviceCode);

  return NextResponse.json(result, {
    status:
      result.status === 'pending' || result.status === 'approved' ? 200 : 400,
  });
}

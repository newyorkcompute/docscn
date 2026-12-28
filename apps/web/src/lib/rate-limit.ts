import type { BetterAuthRateLimitStorage } from 'better-auth';
import { countRateLimitHit, isDatabaseConfigured } from '@docscn/db';

/**
 * Fixed-window rate limits, counted in Postgres so that all servers share them.
 * Without a working database, each server counts in its own memory.
 *
 * Trust boundary: use the rightmost X-Forwarded-For hop (nearest the app).
 * Operators should strip or overwrite client-supplied X-Forwarded-For at the edge.
 */
const buckets = new Map<string, { count: number; resetAt: number }>();
const cleanupIntervalMs = 60 * 1000;
let nextCleanupAt = 0;

function deleteExpiredBuckets(now: number) {
  if (now < nextCleanupAt) {
    return;
  }

  nextCleanupAt = now + cleanupIntervalMs;

  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) {
      buckets.delete(key);
    }
  }
}

export function getClientIp(request: Request) {
  const forwarded = request.headers.get('x-forwarded-for');

  if (forwarded) {
    const hops = forwarded
      .split(',')
      .map((hop) => hop.trim())
      .filter(Boolean);

    if (hops.length > 0) {
      return hops[hops.length - 1] ?? 'unknown';
    }
  }

  return request.headers.get('x-real-ip') || 'unknown';
}

/**
 * Better Auth ignores a header with several addresses and then counts everyone
 * together, so pass on only the one our own limits use.
 */
export function withClientIp(request: Request) {
  const headers = new Headers(request.headers);
  headers.set('x-forwarded-for', getClientIp(request));
  return headers;
}

function countInMemory(key: string, windowMs: number) {
  const now = Date.now();
  deleteExpiredBuckets(now);
  let bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }

  bucket.count += 1;
  return { count: bucket.count, resetInMs: bucket.resetAt - now };
}

async function countHit(key: string, windowMs: number) {
  if (isDatabaseConfigured()) {
    try {
      return await countRateLimitHit(key, windowMs);
    } catch (error) {
      console.error('Shared rate limit failed, counting in memory.', error);
    }
  }

  return countInMemory(key, windowMs);
}

export async function hitRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): Promise<boolean> {
  return (await countHit(key, windowMs)).count > limit;
}

/** Gives Better Auth's own limits, such as the one on sign-in, the same count. */
export const authRateLimitStorage: BetterAuthRateLimitStorage = {
  async consume(key, rule) {
    const { count, resetInMs } = await countHit(
      `auth:${key}`,
      rule.window * 1000,
    );
    const allowed = count <= rule.max;

    return {
      allowed,
      retryAfter: allowed ? null : Math.max(1, Math.ceil(resetInMs / 1000)),
    };
  },
};

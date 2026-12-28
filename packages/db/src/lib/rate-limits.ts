import { createHash } from 'node:crypto';
import { inArray, sql } from 'drizzle-orm';
import { getDb } from './client';
import { rateLimits } from './schema';

const cleanupIntervalMs = 60 * 1000;
const cleanupBatchSize = 1000;
let nextCleanupAt = 0;

/** Skips rows another server is using, so cleanups never block each other. */
async function deleteExpiredRateLimits() {
  const now = Date.now();

  if (now < nextCleanupAt) {
    return;
  }

  nextCleanupAt = now + cleanupIntervalMs;

  const db = getDb();
  const expired = db
    .select({ key: rateLimits.key })
    .from(rateLimits)
    .where(sql`${rateLimits.resetAt} <= now()`)
    .limit(cleanupBatchSize)
    .for('update', { skipLocked: true });

  await db.delete(rateLimits).where(inArray(rateLimits.key, expired));
}

/**
 * Counts one hit in the key's current window. One statement and the database's
 * clock keep the count exact when several servers share the database.
 */
export async function countRateLimitHit(key: string, windowMs: number) {
  await deleteExpiredRateLimits();

  const expired = sql`${rateLimits.resetAt} <= now()`;
  const resetAt = sql`now() + ${windowMs}::double precision * interval '1 millisecond'`;
  const [row] = await getDb()
    .insert(rateLimits)
    // Keys can hold IP addresses and login codes, so only a hash is stored.
    .values({
      key: createHash('sha256').update(key).digest('hex'),
      count: 1,
      resetAt,
    })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${expired} then 1 else ${rateLimits.count} + 1 end`,
        resetAt: sql`case when ${expired} then ${resetAt} else ${rateLimits.resetAt} end`,
      },
    })
    .returning({
      count: rateLimits.count,
      resetInMs: sql<number>`extract(epoch from ${rateLimits.resetAt} - now())::double precision * 1000`,
    });

  if (!row) {
    throw new Error('Rate limit was not counted.');
  }

  return row;
}

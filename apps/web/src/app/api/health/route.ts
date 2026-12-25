import { getDb, isDatabaseConfigured } from '@docscn/db';
import { sql } from 'drizzle-orm';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    if (isDatabaseConfigured()) {
      await getDb().execute(sql`select 1`);
    }

    return Response.json({ status: 'ok' });
  } catch (error) {
    console.error('Health check failed', error);
    return Response.json({ status: 'unavailable' }, { status: 503 });
  }
}

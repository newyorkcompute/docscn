import './container-env.mjs';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

// The Dockerfile bundles this file into the image as its start command.

const migrationLockId = 7_236_401;

async function applyMigrations() {
  const databaseUrl =
    process.env.DATABASE_URL_UNPOOLED?.trim() ||
    process.env.DATABASE_URL?.trim();

  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required.');
  }

  const sql = postgres(databaseUrl, { max: 1, onnotice: () => undefined });

  try {
    // Containers that start together must not run the same migration twice.
    await sql`SELECT pg_advisory_lock(${migrationLockId})`;
    await migrate(drizzle(sql), {
      migrationsFolder: new URL('./migrations', import.meta.url).pathname,
    });
  } finally {
    await sql.end({ timeout: 5 });
  }
}

await applyMigrations();
console.log('Database is up to date.');

await import('./apps/web/server.js');

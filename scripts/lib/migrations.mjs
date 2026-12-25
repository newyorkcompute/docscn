import { fileURLToPath } from 'node:url';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import postgres from 'postgres';

const defaultMigrationsFolder = fileURLToPath(
  new URL('../../packages/db/drizzle', import.meta.url),
);

// Any constant works, as long as every docscn deploy uses the same one.
const advisoryLockId = 7_236_724_426;

/** Prefers a direct connection, in the same order as drizzle.config.ts. */
export function getMigrationDatabaseUrl(env = process.env) {
  return [
    env.DATABASE_URL_UNPOOLED,
    env.POSTGRES_URL_NON_POOLING,
    env.POSTGRES_DATABASE_URL_UNPOOLED,
    env.DATABASE_URL,
    env.POSTGRES_URL,
    env.POSTGRES_DATABASE_URL,
  ].find((value) => value?.trim());
}

/**
 * Decides whether a Vercel build should migrate its database. Previews often
 * share the production database, so they must never change it by default.
 */
export function getDeployMigrationPlan(env = process.env) {
  const setting = env.DOCSCN_MIGRATE_ON_DEPLOY?.trim().toLowerCase();

  if (setting && setting !== 'true' && setting !== 'false') {
    throw new Error('DOCSCN_MIGRATE_ON_DEPLOY must be "true" or "false".');
  }

  if (setting === 'false') {
    return { migrate: false, reason: 'DOCSCN_MIGRATE_ON_DEPLOY is false' };
  }

  if (env.VERCEL_ENV !== 'production' && setting !== 'true') {
    return { migrate: false, reason: 'this is not a production deployment' };
  }

  if (!getMigrationDatabaseUrl(env)) {
    return { migrate: false, reason: 'no database URL is set' };
  }

  return { migrate: true };
}

/**
 * Applies pending migrations in one transaction, using the same bookkeeping
 * table as `drizzle-kit migrate`. Returns how many were applied.
 */
export async function applyMigrations({
  databaseUrl,
  migrationsFolder = defaultMigrationsFolder,
}) {
  const migrations = readMigrationFiles({ migrationsFolder });
  const sql = postgres(databaseUrl, {
    max: 1,
    prepare: false,
    connect_timeout: 15,
    onnotice: () => undefined,
  });

  try {
    return await sql.begin(async (tx) => {
      // Transaction-scoped, so it also works through a connection pooler.
      await tx`select pg_advisory_xact_lock(${advisoryLockId})`;
      // The old version is still serving: fail rather than queue behind a
      // long-running query and block its requests.
      await tx`set local lock_timeout = '10s'`;

      await tx`create schema if not exists drizzle`;
      await tx`
        create table if not exists drizzle.__drizzle_migrations (
          id serial primary key,
          hash text not null,
          created_at bigint
        )
      `;

      const rows =
        await tx`select created_at from drizzle.__drizzle_migrations`;
      const applied = new Set(rows.map((row) => Number(row.created_at)));
      const latestApplied = Math.max(0, ...applied);
      const pending = migrations.filter(
        (migration) => !applied.has(migration.folderMillis),
      );

      // drizzle-kit silently skips these, which leaves the schema incomplete.
      if (pending.some((migration) => migration.folderMillis < latestApplied)) {
        throw new Error(
          'A migration is older than the newest one already applied. Regenerate it with `npm run db:generate` on top of the latest main branch.',
        );
      }

      for (const migration of pending) {
        for (const statement of migration.sql) {
          await tx.unsafe(statement);
        }

        await tx`
          insert into drizzle.__drizzle_migrations (hash, created_at)
          values (${migration.hash}, ${migration.folderMillis})
        `;
      }

      return pending.length;
    });
  } finally {
    await sql.end({ timeout: 5 });
  }
}

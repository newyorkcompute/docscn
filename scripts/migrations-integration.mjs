import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import {
  applyMigrations,
  getDeployMigrationPlan,
  getMigrationDatabaseUrl,
} from './lib/migrations.mjs';

const env = { DATABASE_URL: 'postgres://db' };
const plan = (extra) => getDeployMigrationPlan({ ...env, ...extra }).migrate;

assert.equal(plan({ VERCEL_ENV: 'production' }), true);
assert.equal(plan({ VERCEL_ENV: 'preview' }), false);
assert.equal(plan({}), false);
assert.equal(
  plan({ VERCEL_ENV: 'preview', DOCSCN_MIGRATE_ON_DEPLOY: 'true' }),
  true,
);
assert.equal(
  plan({ VERCEL_ENV: 'production', DOCSCN_MIGRATE_ON_DEPLOY: 'false' }),
  false,
);
assert.equal(plan({ VERCEL_ENV: 'production', DATABASE_URL: '' }), false);
assert.throws(() => plan({ DOCSCN_MIGRATE_ON_DEPLOY: 'yes' }));
assert.equal(
  getMigrationDatabaseUrl({
    ...env,
    DATABASE_URL_UNPOOLED: 'postgres://direct',
  }),
  'postgres://direct',
);

const serverUrl =
  process.env.DATABASE_URL ?? 'postgres://docscn:docscn@localhost:5433/docscn';
const source = fileURLToPath(
  new URL('../packages/db/drizzle', import.meta.url),
);
const folder = await mkdtemp(join(tmpdir(), 'docscn-migrations-'));
const admin = postgres(serverUrl, { max: 1 });
const name = `docscn_migrations_${Date.now()}`;
const testUrl = new URL(serverUrl);
testUrl.pathname = `/${name}`;
const databaseUrl = testUrl.toString();

async function addMigration(tag, when, statements) {
  const path = join(folder, 'meta/_journal.json');
  const journal = JSON.parse(await readFile(path, 'utf8'));
  journal.entries.push({
    idx: journal.entries.length,
    version: '7',
    when,
    tag,
    breakpoints: true,
  });
  await writeFile(path, JSON.stringify(journal));
  await writeFile(
    join(folder, `${tag}.sql`),
    statements.join('\n--> statement-breakpoint\n'),
  );
}

await admin.unsafe(`create database ${name}`);
const db = postgres(databaseUrl, { max: 1 });
const hasTable = async (table) =>
  (await db`select to_regclass(${table}) is not null as found`)[0].found;

try {
  await cp(source, folder, { recursive: true });
  const { entries } = JSON.parse(
    await readFile(join(folder, 'meta/_journal.json'), 'utf8'),
  );

  // Two deployments at once must not both apply the same migration.
  const counts = await Promise.all([
    applyMigrations({ databaseUrl, migrationsFolder: folder }),
    applyMigrations({ databaseUrl, migrationsFolder: folder }),
  ]);
  assert.deepEqual(
    counts.sort((a, b) => a - b),
    [0, entries.length],
  );
  assert.equal(await hasTable('artifact_shares'), true);

  const latest = entries.at(-1).when;

  await addMigration('9001_broken', latest + 1000, [
    'create table half_applied (id text)',
    'select * from missing_table',
  ]);
  await assert.rejects(
    applyMigrations({ databaseUrl, migrationsFolder: folder }),
    /missing_table/,
  );
  assert.equal(await hasTable('half_applied'), false);

  await rm(folder, { recursive: true });
  await cp(source, folder, { recursive: true });
  await addMigration('9002_late', latest - 1, ['create table late (id text)']);
  await assert.rejects(
    applyMigrations({ databaseUrl, migrationsFolder: folder }),
    /older than the newest/,
  );
} finally {
  await db.end();
  await admin.unsafe(`drop database if exists ${name}`);
  await admin.end();
  await rm(folder, { recursive: true, force: true });
}

console.log('Migration tests passed');

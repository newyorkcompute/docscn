import { spawnSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { applyMigrations, getMigrationDatabaseUrl } from './lib/migrations.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const web = fileURLToPath(new URL('../apps/web/', import.meta.url));

function run(args, cwd = root) {
  const { status } = spawnSync('npx', args, { cwd, stdio: 'inherit' });

  if (status !== 0) {
    process.exit(status ?? 1);
  }
}

async function build() {
  run(
    ['opennextjs-cloudflare', 'build', '--config', '../../wrangler.jsonc'],
    web,
  );
  // OpenNext copies .env files, .env.local included, into the bundle. Settings
  // must come from Cloudflare, so local secrets are never uploaded.
  await writeFile(
    new URL('../apps/web/.open-next/cloudflare/next-env.mjs', import.meta.url),
    'export const production = {};\n',
  );
}

async function migrate() {
  if (process.env.DOCSCN_MIGRATE_ON_DEPLOY?.trim() === 'false') {
    console.log(
      'Skipped database migrations: DOCSCN_MIGRATE_ON_DEPLOY is false.',
    );
    return;
  }

  const databaseUrl = getMigrationDatabaseUrl();

  if (!databaseUrl) {
    console.error(
      'Set DATABASE_URL to the production database so migrations can run, or set DOCSCN_MIGRATE_ON_DEPLOY=false.',
    );
    process.exit(1);
  }

  const count = await applyMigrations({ databaseUrl });
  console.log(`Applied ${count} database migration(s).`);
}

const command = process.argv[2];

if (command === 'build') {
  await build();
} else if (command === 'preview') {
  await build();
  run(['wrangler', 'dev', ...process.argv.slice(3)]);
} else if (command === 'deploy') {
  await build();
  await migrate();
  run(['wrangler', 'deploy', ...process.argv.slice(3)]);
} else {
  console.error('Usage: node scripts/cloudflare.mjs <build|preview|deploy>');
  process.exit(1);
}

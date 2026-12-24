import { spawnSync } from 'node:child_process';
import {
  applyMigrations,
  getDeployMigrationPlan,
  getMigrationDatabaseUrl,
} from './lib/migrations.mjs';

const plan = getDeployMigrationPlan();
const build = spawnSync('npx', ['nx', 'build', 'web'], { stdio: 'inherit' });

if (build.status !== 0) {
  process.exit(build.status ?? 1);
}

// Migrate only after a successful build. If this fails, so does the
// deployment, and the previous version stays live.
if (plan.migrate) {
  const count = await applyMigrations({
    databaseUrl: getMigrationDatabaseUrl(),
  });
  console.log(
    count > 0
      ? `Applied ${count} database migration(s).`
      : 'The database is already up to date.',
  );
} else {
  console.log(`Skipped database migrations: ${plan.reason}.`);
}

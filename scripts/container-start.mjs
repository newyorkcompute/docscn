import './container-env.mjs';
import { applyMigrations, getMigrationDatabaseUrl } from './lib/migrations.mjs';

// The Dockerfile bundles this file into the image as its start command.

const databaseUrl = getMigrationDatabaseUrl();

if (!databaseUrl) {
  throw new Error('DATABASE_URL is required.');
}

await applyMigrations({
  databaseUrl,
  migrationsFolder: new URL('./migrations', import.meta.url).pathname,
});
console.log('Database is up to date.');

await import('./apps/web/server.js');

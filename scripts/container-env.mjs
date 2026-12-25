import { readFile } from 'node:fs/promises';

// `NAME_FILE=/path` sets NAME from a file, as in the official Postgres image.
async function loadSecretFiles() {
  for (const name of [
    'BETTER_AUTH_SECRET',
    'DATABASE_URL',
    'DATABASE_PASSWORD',
    'S3_SECRET_ACCESS_KEY',
    'SMTP_URL',
  ]) {
    const path = process.env[`${name}_FILE`];

    if (path && !process.env[name]) {
      process.env[name] = (await readFile(path, 'utf8')).trim();
    }
  }
}

function applyDatabasePassword() {
  const { DATABASE_URL: databaseUrl, DATABASE_PASSWORD: password } =
    process.env;

  if (databaseUrl && password) {
    const url = new URL(databaseUrl);
    url.password = encodeURIComponent(password);
    process.env.DATABASE_URL = url.toString();
  }
}

await loadSecretFiles();
applyDatabasePassword();

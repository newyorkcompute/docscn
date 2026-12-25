import { getRequestScope, type RequestScope } from '@docscn/config';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

type Db = ReturnType<typeof drizzle<typeof schema>>;
type Sql = ReturnType<typeof postgres>;

const globalForDb = globalThis as unknown as {
  docscnSql?: Sql;
  docscnDb?: Db;
};

const requestDbs = new WeakMap<RequestScope, Db>();

const databaseUrlEnvKeys = [
  'DATABASE_URL',
  'POSTGRES_URL',
  'POSTGRES_DATABASE_URL',
] as const;

function readEnvValue(key: string) {
  const value = process.env[key]?.trim();

  return value ? value : undefined;
}

function createSql(databaseUrl: string) {
  return postgres(databaseUrl, {
    prepare: false,
    // Dev HMR can reload modules and leak pools; keep this small.
    max: process.env['NODE_ENV'] === 'development' ? 3 : 10,
    idle_timeout: 20,
    max_lifetime: 60 * 30,
    connect_timeout: 10,
  });
}

export function getDatabaseUrl() {
  const scopedUrl = getRequestScope()?.databaseUrl;

  if (scopedUrl) {
    return scopedUrl;
  }

  for (const key of databaseUrlEnvKeys) {
    const value = readEnvValue(key);

    if (value) {
      return value;
    }
  }

  return undefined;
}

export function isDatabaseConfigured() {
  return Boolean(getDatabaseUrl());
}

function requireDatabaseUrl() {
  const databaseUrl = getDatabaseUrl();

  if (!databaseUrl) {
    throw new Error('DATABASE_URL or POSTGRES_URL is not set.');
  }

  return databaseUrl;
}

function getRequestDb(scope: RequestScope) {
  let db = requestDbs.get(scope);

  if (!db) {
    const sql = postgres(requireDatabaseUrl(), {
      prepare: scope.preparedStatements ?? false,
      // Workers allow six open connections per request.
      max: 5,
      connect_timeout: 10,
    });
    db = drizzle(sql, { schema });
    requestDbs.set(scope, db);
  }

  return db;
}

export function getDb() {
  const scope = getRequestScope();

  if (scope) {
    return getRequestDb(scope);
  }

  if (!globalForDb.docscnDb) {
    const sql = createSql(requireDatabaseUrl());
    globalForDb.docscnSql = sql;
    globalForDb.docscnDb = drizzle(sql, { schema });
  }

  return globalForDb.docscnDb;
}

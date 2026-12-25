import { readFile } from 'node:fs/promises';
import postgres from 'postgres';
import { expect, type APIRequestContext, type Browser } from '@playwright/test';
import { testBaseURL } from './test-env';

export const claimStorageKey = 'docscn.anonymousClaims.v1';

const password = 'docscn-playwright-password';

interface PublishedArtifactResponse {
  artifact: {
    id: string;
    slug: string;
    metadata: {
      title: string;
      visibility: 'public' | 'unlisted' | 'private';
    };
  };
  result: {
    artifactId: string;
    slug: string;
    url: string;
    revisionId: string;
    claimToken?: string;
  };
}

export function uniqueEmail(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}@docscn.local`;
}

export function uniqueTitle(prefix: string) {
  return `${prefix} ${Date.now()} ${Math.random().toString(36).slice(2, 8)}`;
}

export async function newContext(browser: Browser) {
  return browser.newContext({ baseURL: testBaseURL });
}

export async function signUp(
  request: APIRequestContext,
  {
    email,
    name,
  }: {
    email: string;
    name: string;
  },
) {
  const response = await request.post('/api/auth/sign-up/email', {
    headers: {
      origin: testBaseURL,
    },
    data: {
      email,
      name,
      password,
    },
  });

  await expect(response).toBeOK();
}

async function getDatabaseUrl() {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }

  const envLocal = await readFile(
    new URL('../../../.env.local', import.meta.url),
    'utf8',
  );

  return envLocal
    .match(/^\s*DATABASE_URL\s*=\s*(.+)\s*$/m)?.[1]
    ?.replace(/^['"]|['"]$/g, '');
}

export async function markEmailVerified(email: string) {
  const databaseUrl = await getDatabaseUrl();

  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to verify test emails.');
  }

  const sql = postgres(databaseUrl, { max: 1 });

  try {
    await sql`UPDATE "user" SET email_verified = true WHERE email = ${email}`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export async function getPasswordResetToken(email: string) {
  const databaseUrl = await getDatabaseUrl();

  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to read reset tokens.');
  }

  const sql = postgres(databaseUrl, { max: 1 });

  try {
    const [row] = await sql`
      SELECT identifier FROM verification
      WHERE identifier LIKE 'reset-password:%'
        AND value = (SELECT id FROM "user" WHERE email = ${email})
      ORDER BY created_at DESC
      LIMIT 1
    `;

    return String(row?.identifier).replace('reset-password:', '');
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export async function publishArtifact(
  request: APIRequestContext,
  {
    html,
    title,
    visibility = 'unlisted',
  }: {
    html?: string;
    title: string;
    visibility?: 'public' | 'unlisted' | 'private';
  },
) {
  const response = await request.post('/api/artifacts', {
    data: {
      title,
      description: `${title} description`,
      html:
        html ??
        `<!doctype html><html><body><main><h1>${title}</h1><p>Playwright artifact body.</p></main></body></html>`,
      visibility,
      authorName: 'Playwright',
      source: 'automation',
      kind: 'custom-html',
    },
  });

  await expect(response).toBeOK();
  return (await response.json()) as PublishedArtifactResponse;
}

export async function shareArtifact(
  request: APIRequestContext,
  {
    artifactIdOrSlug,
    email,
    role,
  }: {
    artifactIdOrSlug: string;
    email: string;
    role: 'viewer' | 'commenter';
  },
) {
  const response = await request.post(
    `/api/artifacts/${encodeURIComponent(artifactIdOrSlug)}/shares`,
    {
      data: { email, role },
    },
  );

  await expect(response).toBeOK();
}

export async function removeArtifactShare(
  request: APIRequestContext,
  {
    artifactIdOrSlug,
    email,
  }: {
    artifactIdOrSlug: string;
    email: string;
  },
) {
  const response = await request.delete(
    `/api/artifacts/${encodeURIComponent(artifactIdOrSlug)}/shares`,
    {
      data: { email },
    },
  );

  await expect(response).toBeOK();
}

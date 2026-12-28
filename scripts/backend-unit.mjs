import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import postgres from 'postgres';
import { createTestApiKey } from './lib/test-account.mjs';

const base = process.env.DOCSCN_TEST_URL ?? 'http://localhost:3000';
const email = `backend-api-${Date.now()}@docscn.local`;
const password = 'backend-api-password';

async function jsonFetch(path, init = {}) {
  const url = path.startsWith('http') ? path : `${base}${path}`;
  const response = await fetch(url, init);
  const payload = await response.json().catch(() => null);

  assert.ok(
    response.ok,
    `${url} failed ${response.status}: ${JSON.stringify(payload)}`,
  );

  return { response, payload };
}

async function createSignedInCookie({
  emailAddress = email,
  name = 'Backend API Test',
} = {}) {
  const signUp = await jsonFetch('/api/auth/sign-up/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({
      email: emailAddress,
      password,
      name,
    }),
  });
  const setCookie =
    signUp.response.headers.getSetCookie?.() ??
    [signUp.response.headers.get('set-cookie')].filter(Boolean);

  return setCookie.map((value) => value.split(';')[0]).join('; ');
}

async function getDatabaseUrl() {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }

  const envLocal = await readFile('.env.local', 'utf8').catch(() => '');
  const match = envLocal.match(/^\s*DATABASE_URL\s*=\s*(.+)\s*$/m);

  return match?.[1]?.replace(/^['"]|['"]$/g, '');
}

async function markEmailVerified(emailAddress) {
  const databaseUrl = await getDatabaseUrl();

  assert.ok(databaseUrl, 'DATABASE_URL is required to verify test emails.');

  const sql = postgres(databaseUrl, { max: 1 });

  try {
    const rows = await sql`
      UPDATE "user" SET email_verified = true
      WHERE email = ${emailAddress}
      RETURNING id
    `;

    assert.equal(rows.length, 1);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function getPasswordResetToken(emailAddress) {
  const databaseUrl = await getDatabaseUrl();

  assert.ok(databaseUrl, 'DATABASE_URL is required to read reset tokens.');

  const sql = postgres(databaseUrl, { max: 1 });

  try {
    const [row] = await sql`
      SELECT identifier FROM verification
      WHERE identifier LIKE 'reset-password:%'
        AND value = (SELECT id FROM "user" WHERE email = ${emailAddress})
      ORDER BY created_at DESC
      LIMIT 1
    `;

    assert.ok(row, 'No password reset token was created.');
    return row.identifier.replace('reset-password:', '');
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function expireArtifactClaim(artifactId) {
  const databaseUrl = await getDatabaseUrl();

  assert.ok(
    databaseUrl,
    'DATABASE_URL or .env.local DATABASE_URL is required for claim expiry tests.',
  );

  const sql = postgres(databaseUrl, { max: 1 });
  const expiredAt = new Date(Date.now() - 60 * 1000).toISOString();
  const createdAt = new Date(
    Date.now() - 91 * 24 * 60 * 60 * 1000,
  ).toISOString();

  try {
    const updatedRows = await sql`
      UPDATE artifact_claims
      SET created_at = ${createdAt}, expires_at = ${expiredAt}
      WHERE artifact_id = ${artifactId}
      RETURNING artifact_id
    `;

    assert.equal(updatedRows.length, 1);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function cleanupExpiredArtifactClaim(artifactId) {
  const databaseUrl = await getDatabaseUrl();

  assert.ok(
    databaseUrl,
    'DATABASE_URL or .env.local DATABASE_URL is required for claim cleanup tests.',
  );

  await promisify(execFile)(
    process.execPath,
    ['scripts/cleanup-expired-artifact-claims.mjs'],
    { env: { ...process.env, DATABASE_URL: databaseUrl } },
  );

  const sql = postgres(databaseUrl, { max: 1 });

  try {
    const remainingRows = await sql`
      SELECT artifact_id FROM artifact_claims
      WHERE artifact_id = ${artifactId}
    `;

    assert.equal(remainingRows.length, 0);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function createApiKeyViaCliAuth(cookie) {
  // Approvals are limited per IP, so logins that share one would start to fail
  // as this suite grows or runs again.
  const clientIp = `cli-login-${randomUUID()}`;
  const start = await jsonFetch('/api/cli/auth/start', { method: 'POST' });

  assert.match(start.payload.deviceCode, /^docscn_dc_/);
  assert.ok(start.payload.verificationUrl.includes('/cli/login?code='));

  const pending = await jsonFetch('/api/cli/auth/poll', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ deviceCode: start.payload.deviceCode }),
  });
  assert.equal(pending.payload.status, 'pending');

  const approval = await jsonFetch('/api/cli/auth/approve', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      cookie,
      origin: base,
      'x-forwarded-for': clientIp,
    },
    body: JSON.stringify({ userCode: start.payload.userCode.toLowerCase() }),
  });
  assert.equal(approval.payload.status, 'approved');

  // Simultaneous polls must not each get a key.
  const polls = await Promise.all(
    Array.from({ length: 5 }, async () => {
      const response = await fetch(`${base}/api/cli/auth/poll`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ deviceCode: start.payload.deviceCode }),
      });
      return response.json();
    }),
  );
  const approvedPolls = polls.filter((poll) => poll.status === 'approved');
  assert.equal(approvedPolls.length, 1);
  const [approved] = approvedPolls;
  assert.ok(approved.token);

  const consumed = await fetch(`${base}/api/cli/auth/poll`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ deviceCode: start.payload.deviceCode }),
  });
  assert.equal(consumed.status, 400);
  assert.equal((await consumed.json()).status, 'already-consumed');

  return approved.token;
}

function authHeaders(apiKey) {
  return {
    authorization: `Bearer ${apiKey}`,
    'content-type': 'application/json',
  };
}

const cookie = await createSignedInCookie();
const apiKey = await createApiKeyViaCliAuth(cookie);

const me = await jsonFetch('/api/me', {
  headers: { authorization: `Bearer ${apiKey}` },
});
assert.equal(me.payload.principal.kind, 'api-key');

const listedApiKeys = await jsonFetch('/api/api-keys', { headers: { cookie } });
assert.ok(
  Date.now() - Date.parse(listedApiKeys.payload.apiKeys[0].lastUsedAt) < 60_000,
);

const anonymousPublished = await jsonFetch('/api/artifacts', {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    'x-forwarded-for': `claim-test-${Date.now()}`,
  },
  body: JSON.stringify({
    title: 'Anonymous claim artifact',
    description: 'Anonymous artifact to claim after sign-in.',
    html: '<!doctype html><html><body><main><h1>Anonymous claim</h1></main></body></html>',
    visibility: 'private',
    authorName: 'Anonymous Backend API agent',
    source: 'automation',
    kind: 'custom-html',
  }),
});
assert.equal(
  anonymousPublished.payload.artifact.metadata.visibility,
  'unlisted',
);
assert.ok(anonymousPublished.payload.result.claimToken);

const claimResult = await jsonFetch('/api/artifacts/claims', {
  method: 'POST',
  headers: { 'content-type': 'application/json', cookie, origin: base },
  body: JSON.stringify({
    receipts: [
      {
        artifactId: anonymousPublished.payload.result.artifactId,
        slug: anonymousPublished.payload.result.slug,
        title: 'Anonymous claim artifact',
        claimToken: anonymousPublished.payload.result.claimToken,
        createdAt: new Date().toISOString(),
      },
    ],
  }),
});
assert.equal(claimResult.payload.claimed.length, 1);

const duplicateClaimResult = await jsonFetch('/api/artifacts/claims', {
  method: 'POST',
  headers: { 'content-type': 'application/json', cookie, origin: base },
  body: JSON.stringify({
    receipts: [
      {
        artifactId: anonymousPublished.payload.result.artifactId,
        slug: anonymousPublished.payload.result.slug,
        title: 'Anonymous claim artifact',
        claimToken: anonymousPublished.payload.result.claimToken,
        createdAt: new Date().toISOString(),
      },
    ],
  }),
});
assert.deepEqual(duplicateClaimResult.payload.claimed, []);
assert.deepEqual(duplicateClaimResult.payload.skipped, [
  {
    artifactId: anonymousPublished.payload.result.artifactId,
    reason: 'already-owned',
  },
]);

const claimedThread = await jsonFetch(
  `/api/artifacts/${anonymousPublished.payload.result.slug}/threads`,
  {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie, origin: base },
    body: JSON.stringify({
      title: 'Claimed artifact thread',
      body: 'Claimed artifacts should unlock review threads.',
      authorName: 'Backend API Test',
      status: 'open',
    }),
  },
);
assert.equal(claimedThread.payload.thread.status, 'open');

const expiredAnonymousPublished = await jsonFetch('/api/artifacts', {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    'x-forwarded-for': `expired-claim-test-${Date.now()}`,
  },
  body: JSON.stringify({
    title: 'Expired anonymous claim artifact',
    description: 'Anonymous artifact with an expired claim receipt.',
    html: '<!doctype html><html><body><main><h1>Expired anonymous claim</h1></main></body></html>',
    visibility: 'private',
    authorName: 'Anonymous Backend API agent',
    source: 'automation',
    kind: 'custom-html',
  }),
});
await expireArtifactClaim(expiredAnonymousPublished.payload.result.artifactId);

const expiredClaimResult = await jsonFetch('/api/artifacts/claims', {
  method: 'POST',
  headers: { 'content-type': 'application/json', cookie, origin: base },
  body: JSON.stringify({
    receipts: [
      {
        artifactId: expiredAnonymousPublished.payload.result.artifactId,
        slug: expiredAnonymousPublished.payload.result.slug,
        title: 'Expired anonymous claim artifact',
        claimToken: expiredAnonymousPublished.payload.result.claimToken,
        createdAt: new Date().toISOString(),
      },
    ],
  }),
});
assert.deepEqual(expiredClaimResult.payload.claimed, []);
assert.deepEqual(expiredClaimResult.payload.skipped, [
  {
    artifactId: expiredAnonymousPublished.payload.result.artifactId,
    reason: 'expired-token',
  },
]);

await cleanupExpiredArtifactClaim(
  expiredAnonymousPublished.payload.result.artifactId,
);

const cleanedUpExpiredClaimResult = await jsonFetch('/api/artifacts/claims', {
  method: 'POST',
  headers: { 'content-type': 'application/json', cookie, origin: base },
  body: JSON.stringify({
    receipts: [
      {
        artifactId: expiredAnonymousPublished.payload.result.artifactId,
        slug: expiredAnonymousPublished.payload.result.slug,
        title: 'Expired anonymous claim artifact',
        claimToken: expiredAnonymousPublished.payload.result.claimToken,
        createdAt: new Date().toISOString(),
      },
    ],
  }),
});
assert.deepEqual(cleanedUpExpiredClaimResult.payload.claimed, []);
assert.deepEqual(cleanedUpExpiredClaimResult.payload.skipped, [
  {
    artifactId: expiredAnonymousPublished.payload.result.artifactId,
    reason: 'expired-token',
  },
]);

const expiredArtifact = await jsonFetch(
  `/api/artifacts/${expiredAnonymousPublished.payload.result.slug}`,
);
assert.equal(
  expiredArtifact.payload.artifact.slug,
  expiredAnonymousPublished.payload.result.slug,
);

const oversized = await fetch(`${base}/api/artifacts`, {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    'x-forwarded-for': `size-test-${Date.now()}`,
  },
  body: JSON.stringify({
    title: 'Oversized anonymous artifact',
    description: 'Should be rejected.',
    html: `<!doctype html><html><body>${'x'.repeat(1024 * 1024)}</body></html>`,
    visibility: 'unlisted',
    authorName: 'Backend API agent',
    source: 'automation',
    kind: 'custom-html',
  }),
});
assert.equal(oversized.status, 413);

const rateIp = `rate-test-${Date.now()}`;
const publishFromRateIp = async (title) => {
  const response = await fetch(`${base}/api/artifacts`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': rateIp,
    },
    body: JSON.stringify({
      title,
      description: 'Rate limit test.',
      html: '<!doctype html><html><body><main>rate</main></body></html>',
      visibility: 'unlisted',
      authorName: 'Backend API agent',
      source: 'automation',
      kind: 'custom-html',
    }),
  });

  return response.status;
};

// Requests at the same moment must not slip past the limit together.
const rateStatuses = await Promise.all(
  Array.from({ length: 25 }, (_, index) =>
    publishFromRateIp(`Rate test ${index}`),
  ),
);
assert.equal(rateStatuses.filter((status) => status === 201).length, 20);
assert.equal(rateStatuses.filter((status) => status === 429).length, 5);

// The count is in the database, where every server sees it, and starts over
// once its window has passed.
const rateSql = postgres(await getDatabaseUrl(), { max: 1, prepare: false });
try {
  const rateKey = createHash('sha256')
    .update(`anonymous-publish:${rateIp}`)
    .digest('hex');
  const [counted] = await rateSql`
    select count from rate_limits where key = ${rateKey}
  `;
  assert.equal(counted?.count, 25);

  await rateSql`
    update rate_limits set reset_at = now() - interval '1 second'
    where key = ${rateKey}
  `;
  assert.equal(await publishFromRateIp('Rate test after the window'), 201);
} finally {
  await rateSql.end();
}

const published = await jsonFetch('/api/artifacts', {
  method: 'POST',
  headers: authHeaders(apiKey),
  body: JSON.stringify({
    title: 'Backend API artifact',
    description: 'Backend API contract test artifact.',
    html: '<!doctype html><html><body><main><h1>Backend API</h1></main></body></html>',
    visibility: 'private',
    authorName: 'Backend API agent',
    source: 'automation',
    kind: 'custom-html',
  }),
});
const artifactSlug = published.payload.result.slug;

const oversizedRevision = await fetch(
  `${base}/api/artifacts/${artifactSlug}/revisions`,
  {
    method: 'POST',
    headers: authHeaders(apiKey),
    body: JSON.stringify({
      html: `<!doctype html><html><body>${'x'.repeat(1024 * 1024)}</body></html>`,
      summary: 'Should be rejected.',
      authorName: 'Backend API agent',
      source: 'automation',
    }),
  },
);
assert.equal(oversizedRevision.status, 413);

const approveRateIp = `cli-approve-rate-${Date.now()}`;
const approveRateCookie = await createSignedInCookie({
  emailAddress: `cli-approve-rate-${Date.now()}@docscn.local`,
  name: 'CLI Approve Rate Test',
});
for (let index = 0; index < 10; index += 1) {
  const response = await fetch(`${base}/api/cli/auth/approve`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      cookie: approveRateCookie,
      origin: base,
      'x-forwarded-for': approveRateIp,
    },
    body: JSON.stringify({ userCode: 'NOTFOUND1' }),
  });
  assert.equal(response.status, 400);
}
const approveRateLimited = await fetch(`${base}/api/cli/auth/approve`, {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    cookie: approveRateCookie,
    origin: base,
    'x-forwarded-for': approveRateIp,
  },
  body: JSON.stringify({ userCode: 'NOTFOUND2' }),
});
assert.equal(approveRateLimited.status, 429);

const artifact = await jsonFetch(`/api/artifacts/${artifactSlug}`, {
  headers: { authorization: `Bearer ${apiKey}` },
});
assert.equal(artifact.payload.artifact.slug, artifactSlug);

const anonymousPrivateResponse = await fetch(
  `${base}/api/artifacts/${artifactSlug}`,
);
assert.equal(anonymousPrivateResponse.status, 404);

const invitedEmail = `backend-invited-${Date.now()}@docscn.local`;
const invitedCookie = await createSignedInCookie({
  emailAddress: invitedEmail,
  name: 'Backend Invited User',
});
const invitedApiKey = await createApiKeyViaCliAuth(invitedCookie);

const viewerShare = await jsonFetch(`/api/artifacts/${artifactSlug}/shares`, {
  method: 'POST',
  headers: authHeaders(apiKey),
  body: JSON.stringify({ email: invitedEmail.toUpperCase(), role: 'viewer' }),
});
assert.equal(viewerShare.payload.share.email, invitedEmail);
assert.equal(viewerShare.payload.share.role, 'viewer');

const unverifiedAccess = await fetch(`${base}/api/artifacts/${artifactSlug}`, {
  headers: { authorization: `Bearer ${invitedApiKey}` },
});
assert.equal(unverifiedAccess.status, 404);
const unverifiedSessionAccess = await fetch(
  `${base}/api/artifacts/${artifactSlug}`,
  { headers: { cookie: invitedCookie } },
);
assert.equal(unverifiedSessionAccess.status, 404);
await markEmailVerified(invitedEmail);

const shares = await jsonFetch(`/api/artifacts/${artifactSlug}/shares`, {
  headers: { authorization: `Bearer ${apiKey}` },
});
assert.equal(shares.payload.shares.length, 1);

const invitedArtifact = await jsonFetch(`/api/artifacts/${artifactSlug}`, {
  headers: { authorization: `Bearer ${invitedApiKey}` },
});
assert.equal(invitedArtifact.payload.artifact.slug, artifactSlug);

const invitedList = await jsonFetch('/api/artifacts', {
  headers: { authorization: `Bearer ${invitedApiKey}` },
});
const invitedListEntry = invitedList.payload.artifacts.find(
  (candidate) => candidate.slug === artifactSlug,
);
assert.equal(invitedListEntry?.revisions.length, 1);
assert.ok(!('html' in invitedListEntry.revisions[0]));

const viewerThread = await fetch(
  `${base}/api/artifacts/${artifactSlug}/threads`,
  {
    method: 'POST',
    headers: authHeaders(invitedApiKey),
    body: JSON.stringify({
      title: 'Viewer cannot comment',
      body: 'This should be rejected.',
      authorName: 'Backend Invited User',
      status: 'open',
    }),
  },
);
assert.equal(viewerThread.status, 403);

const commenterShare = await jsonFetch(
  `/api/artifacts/${artifactSlug}/shares`,
  {
    method: 'POST',
    headers: authHeaders(apiKey),
    body: JSON.stringify({ email: invitedEmail, role: 'commenter' }),
  },
);
assert.equal(commenterShare.payload.share.role, 'commenter');

const invitedThread = await jsonFetch(
  `/api/artifacts/${artifactSlug}/threads`,
  {
    method: 'POST',
    headers: authHeaders(invitedApiKey),
    body: JSON.stringify({
      title: 'Invited commenter thread',
      body: 'Commenter access should allow review threads.',
      authorName: 'Backend Invited User',
      status: 'open',
    }),
  },
);
assert.equal(invitedThread.payload.thread.status, 'open');

const invitedRevision = await fetch(
  `${base}/api/artifacts/${artifactSlug}/revisions`,
  {
    method: 'POST',
    headers: authHeaders(invitedApiKey),
    body: JSON.stringify({
      html: '<!doctype html><html><body><main><h1>Blocked revision</h1></main></body></html>',
      summary: 'Should not be accepted.',
      authorName: 'Backend Invited User',
      source: 'automation',
    }),
  },
);
assert.equal(invitedRevision.status, 403);

const unlistedVisibility = await jsonFetch(`/api/artifacts/${artifactSlug}`, {
  method: 'PATCH',
  headers: authHeaders(apiKey),
  body: JSON.stringify({ visibility: 'unlisted' }),
});
assert.equal(
  unlistedVisibility.payload.artifact.metadata.visibility,
  'unlisted',
);

const unlistedAnonymous = await jsonFetch(`/api/artifacts/${artifactSlug}`);
assert.equal(unlistedAnonymous.payload.artifact.slug, artifactSlug);

const privateVisibility = await jsonFetch(`/api/artifacts/${artifactSlug}`, {
  method: 'PATCH',
  headers: authHeaders(apiKey),
  body: JSON.stringify({ visibility: 'private' }),
});
assert.equal(privateVisibility.payload.artifact.metadata.visibility, 'private');

const removedShare = await jsonFetch(`/api/artifacts/${artifactSlug}/shares`, {
  method: 'DELETE',
  headers: authHeaders(apiKey),
  body: JSON.stringify({ email: invitedEmail }),
});
assert.equal(removedShare.payload.ok, true);

const removedAccess = await fetch(`${base}/api/artifacts/${artifactSlug}`, {
  headers: { authorization: `Bearer ${invitedApiKey}` },
});
assert.equal(removedAccess.status, 404);

const thread = await jsonFetch(`/api/artifacts/${artifactSlug}/threads`, {
  method: 'POST',
  headers: authHeaders(apiKey),
  body: JSON.stringify({
    title: 'Backend API thread',
    body: 'Please revise this artifact.',
    authorName: 'Backend API agent',
    role: 'agent',
    status: 'needs-revision',
    requestedChange: 'Add more detail.',
    anchorLabel: 'main',
    anchorX: 25,
    anchorY: 50,
  }),
});
assert.equal(thread.payload.thread.comments[0].role, 'agent');
assert.equal(thread.payload.thread.anchor.x, 25);

const comment = await jsonFetch(
  `/api/review-threads/${thread.payload.thread.id}/comments`,
  {
    method: 'POST',
    headers: authHeaders(apiKey),
    body: JSON.stringify({
      body: 'Adding a backend API follow-up.',
      authorName: 'Backend API agent',
      role: 'agent',
    }),
  },
);
assert.equal(comment.payload.comment.role, 'agent');

const feedback = await jsonFetch(`/api/artifacts/${artifactSlug}/feedback`, {
  headers: { authorization: `Bearer ${apiKey}` },
});
assert.equal(feedback.payload.bundle.artifact.slug, artifactSlug);
assert.match(feedback.payload.prompt, /Backend API artifact/);
assert.equal(feedback.payload.bundle.openThreads.length, 2);
assert.ok(
  feedback.payload.bundle.openThreads.some(
    (candidate) => candidate.id === thread.payload.thread.id,
  ),
);

const outsiderArtifact = await jsonFetch('/api/artifacts', {
  method: 'POST',
  headers: authHeaders(invitedApiKey),
  body: JSON.stringify({
    title: 'Outsider artifact',
    description: 'Owned by another user.',
    html: '<!doctype html><html><body></body></html>',
    visibility: 'private',
    authorName: 'Outsider',
    source: 'automation',
    kind: 'custom-html',
  }),
});
await jsonFetch(
  `/api/artifacts/${outsiderArtifact.payload.result.slug}/revisions`,
  {
    method: 'POST',
    headers: authHeaders(invitedApiKey),
    body: JSON.stringify({
      html: '<!doctype html><html><body></body></html>',
      summary: 'Tries to resolve a thread on another artifact.',
      authorName: 'Outsider',
      source: 'automation',
      resolvedThreadIds: [thread.payload.thread.id],
    }),
  },
);
const afterOutsider = await jsonFetch(`/api/artifacts/${artifactSlug}`, {
  headers: { authorization: `Bearer ${apiKey}` },
});
assert.equal(
  afterOutsider.payload.threads.find(
    (candidate) => candidate.id === thread.payload.thread.id,
  ).status,
  'needs-revision',
);

const revision = await jsonFetch(`/api/artifacts/${artifactSlug}/revisions`, {
  method: 'POST',
  headers: authHeaders(apiKey),
  body: JSON.stringify({
    html: '<!doctype html><html><body><main><h1>Backend API revised</h1><p>More detail.</p></main></body></html>',
    summary: 'Addressed backend API test feedback.',
    authorName: 'Backend API agent',
    source: 'automation',
    resolvedThreadIds: [thread.payload.thread.id],
  }),
});
assert.equal(revision.payload.revision.version, 2);

const revisionPath = `/api/artifacts/${artifactSlug}/revisions/${revision.payload.revision.id}`;
const fetchedRevision = await jsonFetch(revisionPath, {
  headers: authHeaders(apiKey),
});
assert.match(fetchedRevision.payload.revision.html, /Backend API revised/);
const listRevisionHtml = async (query = '') => {
  const { payload } = await jsonFetch(
    `/api/artifacts/${artifactSlug}${query}`,
    {
      headers: authHeaders(apiKey),
    },
  );

  return payload.artifact.revisions.map((item) => Boolean(item.html));
};
assert.deepEqual(await listRevisionHtml(), [true, true]);
assert.deepEqual(await listRevisionHtml('?html=current'), [false, true]);
assert.equal(
  (await fetch(`${base}/api/artifacts/${artifactSlug}?html=current`)).status,
  404,
);
// The artifact is private, and a revision only opens through its own artifact.
assert.equal((await fetch(`${base}${revisionPath}`)).status, 404);
assert.equal(
  (
    await fetch(
      `${base}/api/artifacts/${anonymousPublished.payload.result.slug}/revisions/${revision.payload.revision.id}`,
      { headers: authHeaders(apiKey) },
    )
  ).status,
  404,
);

const revisedFeedback = await jsonFetch(
  `/api/artifacts/${artifactSlug}/feedback`,
  { headers: { authorization: `Bearer ${apiKey}` } },
);
assert.deepEqual(
  revisedFeedback.payload.bundle.openThreads.map((candidate) => candidate.id),
  [invitedThread.payload.thread.id],
);
assert.match(revisedFeedback.payload.prompt, /left on v1/);

const unknownRevisionThread = await fetch(
  `${base}/api/artifacts/${artifactSlug}/threads`,
  {
    method: 'POST',
    headers: authHeaders(apiKey),
    body: JSON.stringify({
      title: 'Unknown revision',
      body: 'Should be rejected.',
      authorName: 'Backend API agent',
      revisionId: 'revision-does-not-exist',
    }),
  },
);
assert.equal(unknownRevisionThread.status, 404);

const simultaneousRevisions = await Promise.all(
  Array.from({ length: 5 }, (_, index) =>
    jsonFetch(`/api/artifacts/${artifactSlug}/revisions`, {
      method: 'POST',
      headers: authHeaders(apiKey),
      body: JSON.stringify({
        html: `<!doctype html><html><body>dashboard-html-marker ${index}</body></html>`,
        summary: `Simultaneous revision ${index}`,
        authorName: 'Backend API agent',
        source: 'automation',
      }),
    }),
  ),
);
assert.deepEqual(
  simultaneousRevisions.map(({ payload }) => payload.revision.version).sort(),
  [3, 4, 5, 6, 7],
);

const publicTitle = `Public artifact ${Date.now()}`;
await jsonFetch('/api/artifacts', {
  method: 'POST',
  headers: authHeaders(apiKey),
  body: JSON.stringify({
    title: publicTitle,
    description: 'Only its owner should see this on a dashboard.',
    html: '<!doctype html><html><body>dashboard-html-marker</body></html>',
    visibility: 'public',
    authorName: 'Backend API agent',
    source: 'automation',
    kind: 'custom-html',
  }),
});
await jsonFetch(`/api/artifacts/${artifactSlug}/shares`, {
  method: 'POST',
  headers: authHeaders(apiKey),
  body: JSON.stringify({ email: invitedEmail, role: 'viewer' }),
});
const [ownerDashboard, invitedDashboard, signedOutDashboard] =
  await Promise.all(
    [cookie, invitedCookie, ''].map(async (sessionCookie) => {
      const response = await fetch(`${base}/dashboard`, {
        headers: { cookie: sessionCookie },
      });
      assert.equal(response.status, 200);
      return response.text();
    }),
  );
assert.ok(ownerDashboard.includes(publicTitle));
assert.ok(!ownerDashboard.includes('dashboard-html-marker'));
assert.ok(!invitedDashboard.includes(publicTitle));
assert.ok(invitedDashboard.includes(artifactSlug));
assert.ok(invitedDashboard.includes('Shared with you'));
assert.ok(!signedOutDashboard.includes(publicTitle));

const { artifacts: anonymousList } = (await jsonFetch('/api/artifacts'))
  .payload;
assert.ok(
  anonymousList.some((candidate) => candidate.metadata.title === publicTitle),
);
assert.ok(!anonymousList.some((candidate) => candidate.slug === artifactSlug));
assert.ok(
  anonymousList.every(
    (candidate) => candidate.metadata.visibility === 'public',
  ),
);

const reopened = await jsonFetch(
  `/api/review-threads/${thread.payload.thread.id}`,
  {
    method: 'PATCH',
    headers: authHeaders(apiKey),
    body: JSON.stringify({ status: 'open' }),
  },
);
assert.equal(reopened.payload.thread.status, 'open');

// Review loop: notifications, mentions, and agent handoffs.
const loopId = Date.now();
const loopOwnerCookie = await createSignedInCookie({
  emailAddress: `loop-owner-${loopId}@docscn.local`,
  name: 'Loop Owner',
});
const loopOwnerKey = await createApiKeyViaCliAuth(loopOwnerCookie);
const loopReviewerEmail = `loop-reviewer-${loopId}@docscn.local`;
const loopReviewerCookie = await createSignedInCookie({
  emailAddress: loopReviewerEmail,
  name: 'Loop Reviewer',
});
const loopReviewerKey = await createApiKeyViaCliAuth(loopReviewerCookie);
const asLoopOwner = {
  'content-type': 'application/json',
  cookie: loopOwnerCookie,
  origin: base,
};
const asLoopReviewer = {
  'content-type': 'application/json',
  cookie: loopReviewerCookie,
  origin: base,
};

async function send(path, method, headers, body = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    body: JSON.stringify(body),
  });

  return { status: response.status, payload: await response.json() };
}

async function readInbox(headers) {
  return (await jsonFetch('/api/notifications', { headers })).payload;
}

const loopSlug = (
  await jsonFetch('/api/artifacts', {
    method: 'POST',
    headers: authHeaders(loopOwnerKey),
    body: JSON.stringify({
      title: 'Loop artifact',
      description: 'Review loop test.',
      html: '<!doctype html><html><body><h1>Loop v1</h1></body></html>',
      visibility: 'private',
      authorName: 'Loop agent',
      source: 'automation',
      kind: 'custom-html',
    }),
  })
).payload.result.slug;
await jsonFetch(`/api/artifacts/${loopSlug}/shares`, {
  method: 'POST',
  headers: authHeaders(loopOwnerKey),
  body: JSON.stringify({ email: loopReviewerEmail, role: 'commenter' }),
});

async function createLoopThread(headers, body) {
  const created = await send(
    `/api/artifacts/${loopSlug}/threads`,
    'POST',
    headers,
    { title: 'Loop thread', body, authorName: 'ignored', role: 'human' },
  );
  assert.equal(created.status, 201);
  return created.payload;
}

// An invited email must be verified before it receives private content.
await createLoopThread(asLoopOwner, 'Hello @Loop Reviewer');
await markEmailVerified(loopReviewerEmail);
assert.equal((await readInbox(asLoopReviewer)).notifications.length, 0);

const mentionThread = (
  await createLoopThread(asLoopOwner, 'Please check this, @loop reviewer.')
).thread;
let reviewerInbox = await readInbox(asLoopReviewer);
assert.equal(reviewerInbox.unreadCount, 1);
assert.equal(reviewerInbox.notifications[0].type, 'mention');
assert.equal(reviewerInbox.notifications[0].threadId, mentionThread.id);
assert.equal(reviewerInbox.notifications[0].actor.name, 'Loop Owner');
assert.equal((await readInbox(asLoopOwner)).unreadCount, 0);

await send(
  `/api/review-threads/${mentionThread.id}/comments`,
  'POST',
  asLoopReviewer,
  { body: 'Checked.', authorName: 'ignored' },
);
assert.equal((await readInbox(asLoopOwner)).notifications[0].type, 'reply');

// Only the owner's own mention reaches the agent.
const reviewerThread = await createLoopThread(
  asLoopReviewer,
  '@agent make the heading blue',
);
assert.equal(reviewerThread.handoff, undefined);
const ownerInbox = await readInbox(asLoopOwner);
assert.equal(ownerInbox.notifications[0].type, 'comment');
assert.equal(ownerInbox.notifications[0].actor.name, 'Loop Reviewer');

const handoffPath = `/api/artifacts/${loopSlug}/handoffs`;
assert.equal(
  (await send(handoffPath, 'POST', asLoopReviewer)).status,
  403,
  'reviewers cannot send comments to the agent',
);
const sent = await send(handoffPath, 'POST', asLoopOwner, {
  threadIds: [reviewerThread.thread.id],
});
assert.equal(sent.status, 201);
assert.equal(sent.payload.handoff.status, 'queued');
const loopHandoffId = sent.payload.handoff.id;
assert.equal(
  (
    await send(handoffPath, 'POST', asLoopOwner, {
      threadIds: [reviewerThread.thread.id],
    })
  ).status,
  409,
);
const mentionedAgent = await send(
  `/api/review-threads/${mentionThread.id}/comments`,
  'POST',
  asLoopOwner,
  { body: '@Agent handle this too', authorName: 'ignored' },
);
const secondHandoffId = mentionedAgent.payload.handoff.id;
assert.equal(
  (
    await send(
      `/api/review-threads/${mentionThread.id}/comments`,
      'POST',
      authHeaders(loopOwnerKey),
      { body: '@agent again', authorName: 'Loop agent' },
    )
  ).payload.handoff,
  undefined,
  'agents cannot trigger themselves',
);

// A comment added after sending is not approved for the agent.
await send(
  `/api/review-threads/${reviewerThread.thread.id}/comments`,
  'POST',
  asLoopReviewer,
  { body: 'late-comment-marker', authorName: 'ignored' },
);
assert.equal(
  (
    await send(
      `/api/handoffs/${loopHandoffId}/claim`,
      'POST',
      authHeaders(loopReviewerKey),
    )
  ).status,
  404,
  'handoffs are only visible to the artifact owner',
);
const claims = await Promise.all(
  Array.from({ length: 4 }, () =>
    send(
      `/api/handoffs/${loopHandoffId}/claim`,
      'POST',
      authHeaders(loopOwnerKey),
      { agentName: 'Loop agent' },
    ),
  ),
);
assert.deepEqual(
  claims.map((claim) => claim.status).sort(),
  [200, 409, 409, 409],
);
const { task } = claims.find((claim) => claim.status === 200).payload;
assert.match(task.prompt, /make the heading blue/);
assert.doesNotMatch(task.prompt, /late-comment-marker|handle this too/);
assert.match(task.html, /Loop v1/);
assert.equal(
  (
    await send(
      `/api/handoffs/${secondHandoffId}/claim`,
      'POST',
      authHeaders(loopOwnerKey),
    )
  ).status,
  409,
  'one handoff per artifact at a time',
);

const revisionBody = {
  html: '<!doctype html><html><body><h1>Loop v2</h1></body></html>',
  summary: 'Made the heading blue.',
  authorName: 'Loop agent',
  handoffId: loopHandoffId,
};
const loopRevisionPath = `/api/artifacts/${loopSlug}/revisions`;
const loopRevision = await send(
  loopRevisionPath,
  'POST',
  authHeaders(loopOwnerKey),
  revisionBody,
);
assert.equal(loopRevision.status, 201);
assert.equal(
  (
    await send(
      loopRevisionPath,
      'POST',
      authHeaders(loopOwnerKey),
      revisionBody,
    )
  ).status,
  409,
  'a finished handoff accepts no second revision',
);

const loopHandoffs = (await jsonFetch(handoffPath, { headers: asLoopReviewer }))
  .payload.handoffs;
const finishedHandoff = loopHandoffs.find(({ id }) => id === loopHandoffId);
assert.equal(finishedHandoff.status, 'done');
assert.equal(
  finishedHandoff.resultRevisionId,
  loopRevision.payload.revision.id,
);
const loopArtifact = (
  await jsonFetch(`/api/artifacts/${loopSlug}`, { headers: asLoopOwner })
).payload;
assert.equal(loopArtifact.artifact.revisions.length, 2);
assert.equal(
  loopArtifact.threads.find(({ id }) => id === reviewerThread.thread.id).status,
  'open',
  'a thread with a newer comment stays open',
);
assert.equal(
  (await readInbox(asLoopOwner)).notifications[0].type,
  'handoff-done',
);

// The second handoff finishes normally and resolves its thread.
assert.equal(
  (
    await send(
      `/api/handoffs/${secondHandoffId}/claim`,
      'POST',
      authHeaders(loopOwnerKey),
    )
  ).status,
  200,
);
assert.equal(
  (
    await send(
      `/api/handoffs/${secondHandoffId}`,
      'PATCH',
      authHeaders(loopOwnerKey),
      { message: 'Halfway there' },
    )
  ).payload.handoff.message,
  'Halfway there',
);
await send(loopRevisionPath, 'POST', authHeaders(loopOwnerKey), {
  ...revisionBody,
  handoffId: secondHandoffId,
});
assert.equal(
  (
    await jsonFetch(`/api/artifacts/${loopSlug}`, { headers: asLoopOwner })
  ).payload.threads.find(({ id }) => id === mentionThread.id).status,
  'resolved',
);

const canceled = await send(handoffPath, 'POST', asLoopOwner);
assert.equal(canceled.status, 201);
const canceledPath = `/api/handoffs/${canceled.payload.handoff.id}`;
assert.equal(
  (await send(canceledPath, 'PATCH', asLoopOwner, { status: 'canceled' }))
    .status,
  200,
);
assert.equal(
  (await send(`${canceledPath}/claim`, 'POST', authHeaders(loopOwnerKey)))
    .status,
  409,
);

// Failures reach the owner with the reason.
const failing = await send(handoffPath, 'POST', asLoopOwner);
const failingPath = `/api/handoffs/${failing.payload.handoff.id}`;
await send(`${failingPath}/claim`, 'POST', authHeaders(loopOwnerKey));
await send(failingPath, 'PATCH', authHeaders(loopOwnerKey), {
  status: 'failed',
  message: 'Out of credits',
});
const failedNotification = (await readInbox(asLoopOwner)).notifications[0];
assert.equal(failedNotification.type, 'handoff-failed');
assert.equal(failedNotification.excerpt, 'Out of credits');

reviewerInbox = await readInbox(asLoopReviewer);
assert.equal(reviewerInbox.notifications[0].type, 'revision');
assert.ok(reviewerInbox.notifications.some(({ type }) => type === 'reply'));
await send('/api/notifications/read', 'POST', asLoopReviewer, {
  threadId: mentionThread.id,
});
assert.ok(
  (await readInbox(asLoopReviewer)).notifications
    .filter(({ threadId }) => threadId === mentionThread.id)
    .every(({ readAt }) => readAt),
);
assert.equal(
  (await send('/api/notifications/read', 'POST', asLoopReviewer)).status,
  400,
);
await send('/api/notifications/read', 'POST', asLoopReviewer, { all: true });
assert.equal((await readInbox(asLoopReviewer)).unreadCount, 0);
assert.ok((await readInbox(asLoopOwner)).unreadCount > 0);

// Losing access hides earlier notifications.
await jsonFetch(`/api/artifacts/${loopSlug}/shares`, {
  method: 'DELETE',
  headers: authHeaders(loopOwnerKey),
  body: JSON.stringify({ email: loopReviewerEmail }),
});
assert.equal((await readInbox(asLoopReviewer)).notifications.length, 0);

for (const emailEnabled of [false, true]) {
  const updated = await send(
    '/api/notifications/preferences',
    'PATCH',
    asLoopOwner,
    { emailEnabled },
  );
  assert.equal(updated.payload.preferences.emailEnabled, emailEnabled);
}

for (const path of ['/api/notifications', '/api/handoffs']) {
  assert.equal((await fetch(`${base}${path}`)).status, 401);
}

const renamed = await jsonFetch(`/api/artifacts/${artifactSlug}`, {
  method: 'PATCH',
  headers: authHeaders(apiKey),
  body: JSON.stringify({ title: '  Renamed artifact  ' }),
});
assert.equal(renamed.payload.artifact.metadata.title, 'Renamed artifact');
assert.equal(renamed.payload.artifact.metadata.visibility, 'private');
assert.equal(renamed.payload.artifact.slug, artifactSlug);

for (const body of [{}, { title: '   ' }, { title: 'x'.repeat(201) }]) {
  const invalidUpdate = await fetch(`${base}/api/artifacts/${artifactSlug}`, {
    method: 'PATCH',
    headers: authHeaders(apiKey),
    body: JSON.stringify(body),
  });
  assert.equal(invalidUpdate.status, 400);
}

for (const [headers, status] of [
  [authHeaders(invitedApiKey), 403],
  [{ 'content-type': 'application/json' }, 401],
]) {
  for (const init of [
    { method: 'PATCH', body: JSON.stringify({ title: 'Not yours' }) },
    { method: 'DELETE' },
  ]) {
    const blocked = await fetch(`${base}/api/artifacts/${artifactSlug}`, {
      ...init,
      headers,
    });
    assert.equal(blocked.status, status);
  }
}

await jsonFetch(`/api/artifacts/${artifactSlug}`, {
  method: 'DELETE',
  headers: authHeaders(apiKey),
});
const deletedArtifact = await fetch(`${base}/api/artifacts/${artifactSlug}`, {
  headers: authHeaders(apiKey),
});
assert.equal(deletedArtifact.status, 404);
const outsiderArtifactAfterDelete = await jsonFetch(
  `/api/artifacts/${outsiderArtifact.payload.result.slug}`,
  { headers: authHeaders(invitedApiKey) },
);
assert.equal(outsiderArtifactAfterDelete.payload.artifact.revisions.length, 2);

const newPassword = 'backend-api-new-password';
await jsonFetch('/api/auth/request-password-reset', {
  method: 'POST',
  headers: { 'content-type': 'application/json', origin: base },
  body: JSON.stringify({ email }),
});
const resetToken = await getPasswordResetToken(email);
// A login that was approved before the reset must not create a key after it.
const pendingLogin = await jsonFetch('/api/cli/auth/start', { method: 'POST' });
await jsonFetch('/api/cli/auth/approve', {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    cookie,
    'x-forwarded-for': `cli-login-${randomUUID()}`,
  },
  body: JSON.stringify({ userCode: pendingLogin.payload.userCode }),
});
await jsonFetch('/api/auth/reset-password', {
  method: 'POST',
  headers: { 'content-type': 'application/json', origin: base },
  body: JSON.stringify({ newPassword, token: resetToken }),
});
const reusedResetToken = await fetch(`${base}/api/auth/reset-password`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', origin: base },
  body: JSON.stringify({ newPassword: password, token: resetToken }),
});
assert.equal(reusedResetToken.status, 400);

const [oldKey, oldSession, oldLogin, otherKey] = await Promise.all([
  fetch(`${base}/api/me`, { headers: authHeaders(apiKey) }),
  fetch(`${base}/api/me`, { headers: { cookie } }),
  fetch(`${base}/api/cli/auth/poll`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ deviceCode: pendingLogin.payload.deviceCode }),
  }),
  fetch(`${base}/api/me`, { headers: authHeaders(invitedApiKey) }),
]);
assert.equal(oldKey.status, 401);
assert.equal(oldSession.status, 401);
assert.equal((await oldLogin.json()).token, undefined);
assert.equal(otherKey.status, 200);

for (const [candidate, status] of [
  [password, 401],
  [newPassword, 200],
]) {
  const signIn = await fetch(`${base}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({ email, password: candidate }),
  });
  assert.equal(signIn.status, status);
}

const openApi = await jsonFetch('/openapi.json');
assert.equal(openApi.payload.openapi, '3.1.0');
assert.ok(openApi.payload.paths['/api/artifacts/{artifactIdOrSlug}/feedback']);
assert.equal(openApi.payload.servers[0].url, base);

const forwardedStart = await jsonFetch('/api/cli/auth/start', {
  method: 'POST',
  headers: {
    'x-forwarded-host': 'docs.example.com',
    'x-forwarded-proto': 'https',
  },
});
assert.ok(
  forwardedStart.payload.verificationUrl.startsWith(
    'https://docs.example.com/cli/login?code=',
  ),
);

// One login polls about 300 times before its code expires.
for (let sent = 0; sent < 300; sent += 20) {
  const polls = await Promise.all(
    Array.from({ length: 20 }, () =>
      jsonFetch('/api/cli/auth/poll', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ deviceCode: forwardedStart.payload.deviceCode }),
      }),
    ),
  );
  assert.ok(polls.every(({ payload }) => payload.status === 'pending'));
}

const appCsp = (await fetch(`${base}/`)).headers.get('content-security-policy');
assert.match(appCsp, /default-src 'self'/);
assert.match(appCsp, /base-uri 'self'; form-action 'self'/);
for (const path of ['/install', '/openapi.json']) {
  assert.match(
    (await fetch(`${base}${path}`)).headers.get('cache-control'),
    /^private/,
  );
}
const frameCsp = (await fetch(`${base}/artifact-frame`)).headers.get(
  'content-security-policy',
);
assert.match(frameCsp, /^sandbox allow-scripts allow-forms;/);
assert.doesNotMatch(frameCsp, /allow-same-origin|default-src 'self'/);

// Docs sites
const siteCookie = await createSignedInCookie({
  emailAddress: `backend-site-owner-${Date.now()}@docscn.local`,
});
const siteKey = await createApiKeyViaCliAuth(siteCookie);
const siteSources = {
  'index.md': `# Site ${Date.now()}\n\n[Setup](guide/setup.md) [broken](nope.md) ![logo](logo.svg)`,
  'guide/setup.md': '# Setup\n\n## Install\n\nCalibrate the flux capacitor.',
  'logo.svg':
    '<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>',
};
const sha256 = (content) => createHash('sha256').update(content).digest('hex');
const listSiteFiles = (sources) =>
  Object.entries(sources).map(([path, content]) => ({
    path,
    sha256: sha256(content),
  }));
const sendSite = (path, body, key = siteKey) =>
  fetch(`${base}${path}`, {
    method: 'POST',
    headers: key ? authHeaders(key) : { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
const uploadBlob = (hash, content, key = siteKey) =>
  fetch(`${base}/api/site-blobs/${hash}`, {
    method: 'PUT',
    headers: key ? { authorization: `Bearer ${key}` } : {},
    body: content,
  });

const siteFiles = listSiteFiles(siteSources);
assert.equal(
  (await sendSite('/api/sites', { files: siteFiles }, null)).status,
  401,
);
assert.equal((await uploadBlob(sha256('x'), 'x', null)).status, 401);
assert.equal((await uploadBlob(sha256('x'), 'y')).status, 400);
assert.equal(
  (await uploadBlob(sha256('x'), new Uint8Array(4 * 1024 * 1024 + 1))).status,
  413,
);

for (const files of [
  [],
  [{ path: '../index.md', sha256: siteFiles[0].sha256 }],
  [{ path: 'index.html', sha256: siteFiles[0].sha256 }],
  [siteFiles[0], siteFiles[0]],
  [siteFiles[2]],
]) {
  assert.equal((await sendSite('/api/sites', { files })).status, 400);
}

const needsUpload = await sendSite('/api/sites', { files: siteFiles });
assert.equal(needsUpload.status, 409);
assert.deepEqual(
  (await needsUpload.json()).missing.sort(),
  siteFiles.map((file) => file.sha256).sort(),
);

const uploadBatch = (contents, key = siteKey) => {
  const body = new FormData();

  for (const content of contents) {
    body.append('files', new Blob([content]), 'file');
  }

  return fetch(`${base}/api/site-blobs`, {
    method: 'POST',
    headers: key ? { authorization: `Bearer ${key}` } : {},
    body,
  });
};
const [firstContent, ...otherContents] = Object.values(siteSources);

assert.equal((await uploadBatch(['x'], null)).status, 401);
assert.equal((await uploadBatch([])).status, 400);
assert.equal((await uploadBatch(Array(101).fill('x'))).status, 413);
assert.equal(
  (await uploadBatch([new Uint8Array(5 * 1024 * 1024)])).status,
  413,
);
assert.equal(
  (await uploadBlob(sha256(firstContent), firstContent)).status,
  201,
);

// Files that are already stored, or sent twice, do no harm.
const batchContents = [firstContent, ...otherContents, ...otherContents];
const batchUpload = await uploadBatch(batchContents);
assert.equal(batchUpload.status, 201);
assert.deepEqual((await batchUpload.json()).sha256s, batchContents.map(sha256));

const sitePublish = await sendSite('/api/sites', {
  files: siteFiles,
  visibility: 'private',
});
assert.equal(sitePublish.status, 201);
const { result: site } = await sitePublish.json();
assert.match(site.title, /^Site \d+$/);
assert.equal(site.url, `/sites/${site.slug}`);
assert.equal(site.pageCount, 2);
assert.deepEqual(site.warnings, [
  'index.md: "nope.md" does not match a published file.',
]);

const readAsOwner = (path) =>
  fetch(`${base}${path}`, {
    headers: { cookie: siteCookie },
    redirect: 'manual',
  });
const siteUrls = [
  site.url,
  `${site.url}/guide/setup`,
  `/site-files/${site.slug}/logo.svg`,
  `/api/sites/${site.artifactId}/search?q=flux`,
];

for (const url of siteUrls) {
  assert.equal((await readAsOwner(url)).status, 200, url);
  assert.equal((await fetch(`${base}${url}`)).status, 404, `private ${url}`);
}

const homeHtml = await (await readAsOwner(site.url)).text();
assert.ok(homeHtml.includes(`href="${site.url}/guide/setup"`));
assert.ok(homeHtml.includes(`src="/site-files/${site.slug}/logo.svg"`));

const logo = await readAsOwner(`/site-files/${site.slug}/logo.svg`);
assert.equal(logo.headers.get('content-type'), 'image/svg+xml');
assert.match(logo.headers.get('content-security-policy'), /sandbox/);
assert.equal(await logo.text(), siteSources['logo.svg']);

const readCachedLogo = async (etag, headers = { cookie: siteCookie }) => {
  const response = await fetch(`${base}/site-files/${site.slug}/logo.svg`, {
    headers: { ...headers, 'if-none-match': etag },
  });

  return { status: response.status, body: await response.text() };
};
const logoEtag = logo.headers.get('etag');

for (const etag of [logoEtag, `W/${logoEtag}`]) {
  assert.deepEqual(await readCachedLogo(etag), { status: 304, body: '' });
}

assert.deepEqual(await readCachedLogo(`"${'0'.repeat(64)}"`), {
  status: 200,
  body: siteSources['logo.svg'],
});
assert.equal((await readCachedLogo(logoEtag, {})).status, 404);

const siteSearch = await (await readAsOwner(siteUrls[3])).json();
assert.equal(siteSearch.results[0].route, 'guide/setup');
assert.equal(siteSearch.results[0].anchor, 'install');

for (const [from, to] of [
  [`${site.url}/guide/setup.md`, `${site.url}/guide/setup`],
  [`/artifacts/${site.slug}`, site.url],
]) {
  const redirected = await readAsOwner(from);
  assert.equal(redirected.status, 307);
  assert.ok(redirected.headers.get('location').endsWith(to));
}

// One person's uploads are not available to another.
const otherCookie = await createSignedInCookie({
  emailAddress: `backend-sites-${Date.now()}@docscn.local`,
});
const otherSiteKey = await createApiKeyViaCliAuth(otherCookie);
assert.equal(
  (await sendSite('/api/sites', { files: siteFiles }, otherSiteKey)).status,
  409,
);

const changedSources = {
  ...siteSources,
  'guide/setup.md': '# Setup\n\nReplaced.',
};
const changedFiles = listSiteFiles(changedSources);
const siteRevisionPath = `/api/sites/${site.slug}/revisions`;
assert.equal(
  (
    await sendSite(
      siteRevisionPath,
      { files: changedFiles, summary: 'x' },
      otherSiteKey,
    )
  ).status,
  404,
);
const needsOneFile = await sendSite(siteRevisionPath, {
  files: changedFiles,
  summary: 'Update setup',
});
assert.deepEqual((await needsOneFile.json()).missing, [changedFiles[1].sha256]);
await uploadBlob(changedFiles[1].sha256, changedSources['guide/setup.md']);
const siteRevision = await sendSite(siteRevisionPath, {
  files: changedFiles,
  summary: 'Update setup',
});
assert.equal(siteRevision.status, 201);
assert.equal((await siteRevision.json()).result.revisionVersion, 2);
assert.match(
  await (await readAsOwner(`${site.url}/guide/setup`)).text(),
  /Replaced\./,
);
assert.deepEqual((await (await readAsOwner(siteUrls[3])).json()).results, []);

const htmlRevision = await sendSite(`/api/artifacts/${site.slug}/revisions`, {
  html: '<html></html>',
  summary: 'x',
  authorName: 'x',
});
assert.equal(htmlRevision.status, 400);

// Deleting a site keeps the files that another site still uses.
const secondSite = await (
  await sendSite('/api/sites', { files: changedFiles })
).json();
const deleteSite = (id) =>
  fetch(`${base}/api/artifacts/${id}`, {
    method: 'DELETE',
    headers: authHeaders(siteKey),
  });
assert.equal((await deleteSite(site.artifactId)).status, 200);
assert.equal((await readAsOwner(siteUrls[2])).status, 404);
assert.equal((await readAsOwner(secondSite.result.url)).status, 200);
const afterFirstDelete = await sendSite('/api/sites', { files: siteFiles });
assert.deepEqual((await afterFirstDelete.json()).missing, [
  siteFiles[1].sha256,
]);
assert.equal((await deleteSite(secondSite.result.artifactId)).status, 200);
const afterLastDelete = await sendSite('/api/sites', { files: siteFiles });
assert.equal((await afterLastDelete.json()).missing.length, siteFiles.length);

// Publishing checks the title and source
const checkedArtifact = {
  title: 'Checked artifact',
  description: 'Input checks.',
  html: '<!doctype html><html><body><h1>Checked</h1></body></html>',
  visibility: 'unlisted',
  authorName: 'Agent',
  source: { not: 'a source' },
  kind: 'custom-html',
};
const publishChecked = (changes) =>
  send('/api/artifacts', 'POST', authHeaders(siteKey), {
    ...checkedArtifact,
    ...changes,
  });

assert.equal((await publishChecked({ title: 'x'.repeat(201) })).status, 400);
assert.equal((await publishChecked({ title: 'a\0b' })).status, 400);
const checked = (await publishChecked()).payload;
assert.equal(checked.artifact.metadata.source, 'web');

// Commenters cannot choose who a comment appears to be from.
const namelessCookie = await createSignedInCookie({
  emailAddress: `nameless-${Date.now()}@docscn.local`,
  name: ' ',
});
const checkedThreadPath = `/api/artifacts/${checked.result.slug}/threads`;
const spoofed = { title: 'x', body: 'x', authorName: 'Sid', role: 'system' };
const sessionThread = await send(
  checkedThreadPath,
  'POST',
  { cookie: namelessCookie, 'content-type': 'application/json' },
  spoofed,
);
assert.equal(sessionThread.payload.thread.comments[0].role, 'human');
assert.equal(
  sessionThread.payload.thread.comments[0].author.name,
  'Unnamed user',
);
const keyComment = await send(
  `/api/review-threads/${sessionThread.payload.thread.id}/comments`,
  'POST',
  authHeaders(siteKey),
  spoofed,
);
assert.equal(keyComment.payload.comment.role, 'agent');
const humanKeyComment = await send(
  `/api/review-threads/${sessionThread.payload.thread.id}/comments`,
  'POST',
  { ...authHeaders(await createApiKeyViaCliAuth(namelessCookie)) },
  { ...spoofed, role: 'human' },
);
assert.equal(humanKeyComment.payload.comment.role, 'human');
assert.equal(humanKeyComment.payload.comment.author.name, 'Unnamed user');

// Unlisted artifacts rely on slugs that nobody can guess.
assert.match(checked.result.slug, /^checked-artifact-[0-9a-f]{16}$/);

// The first account to approve a CLI login keeps it.
const contestedLogin = await jsonFetch('/api/cli/auth/start', {
  method: 'POST',
});
const approveContested = (cookie) =>
  send(
    '/api/cli/auth/approve',
    'POST',
    {
      cookie,
      'content-type': 'application/json',
      'x-forwarded-for': `cli-login-${randomUUID()}`,
    },
    { userCode: contestedLogin.payload.userCode },
  );
assert.equal((await approveContested(namelessCookie)).status, 200);
assert.equal((await approveContested(invitedCookie)).status, 400);
assert.equal((await approveContested(namelessCookie)).status, 200);

// Large bodies are cut off, also when they do not announce their size.
// The sizes are just over each limit: the server may close the connection
// while more is on its way.
const streamBody = (path, method, kilobytes, headers = {}) =>
  fetch(`${base}${path}`, {
    method,
    duplex: 'half',
    headers: { 'content-type': 'application/json', origin: base, ...headers },
    body: new ReadableStream({
      start(controller) {
        const chunk = new TextEncoder().encode(' '.repeat(64 * 1024));

        for (let sent = 0; sent < kilobytes; sent += 64) {
          controller.enqueue(chunk);
        }

        controller.enqueue(new TextEncoder().encode('{"deviceCode":"x"}'));
        controller.close();
      },
    }),
  });
const expectTooLarge = async (path, method, kilobytes, status, headers) =>
  assert.equal(
    (await streamBody(path, method, kilobytes, headers)).status,
    status,
    path,
  );
const unknownDevice = await streamBody('/api/cli/auth/poll', 'POST', 0);
assert.equal((await unknownDevice.json()).status, 'not-found');
const cutOffPoll = await streamBody('/api/cli/auth/poll', 'POST', 1024);
assert.equal((await cutOffPoll.json()).error, 'Missing CLI device code.');
await expectTooLarge('/api/auth/sign-in/email', 'POST', 64, 413);
await expectTooLarge(
  `/api/site-blobs/${'0'.repeat(64)}`,
  'PUT',
  4096 + 64,
  413,
  authHeaders(siteKey),
);

// HTML that storage cannot return is an error, not a blank artifact.
const storageSql = postgres(await getDatabaseUrl(), { max: 1 });
await storageSql`
  UPDATE artifact_revisions SET html = '', html_object_key = 'missing.html'
  WHERE artifact_id = ${checked.result.artifactId}
`;
await storageSql.end({ timeout: 5 });
const checkedPath = `/api/artifacts/${checked.result.slug}`;
for (const path of [
  checkedPath,
  `${checkedPath}?html=current`,
  `${checkedPath}/revisions/${checked.result.revisionId}`,
]) {
  assert.equal((await fetch(`${base}${path}`)).status, 503, path);
}
const unavailablePage = await fetch(`${base}${checked.result.url}`);
assert.equal(unavailablePage.status, 200);
assert.match(await unavailablePage.text(), /could not be loaded/);

// Each account can store a limited amount of HTML, however it gets there.
const fullKey = await createTestApiKey(base, 'Full Storage');
const sendHtml = (path, body) =>
  fetch(`${base}${path}`, {
    method: 'POST',
    headers: authHeaders(fullKey),
    body: JSON.stringify({
      html: '<!doctype html><html><body>Storage</body></html>',
      authorName: 'Storage agent',
      ...body,
    }),
  });
const publishToFull = (fields) =>
  sendHtml('/api/artifacts', {
    title: 'Storage',
    description: 'Fills the storage.',
    visibility: 'unlisted',
    kind: 'custom-html',
    ...fields,
  });
const reviseFull = (slug) =>
  sendHtml(`/api/artifacts/${slug}/revisions`, { summary: 'More' });
const { result: bigPage } = await (await publishToFull()).json();
const megabyte = 1024 * 1024;
const limitBytes =
  Number(process.env.DOCSCN_HTML_STORAGE_LIMIT_MB || 200) * megabyte;
const fullSql = postgres(await getDatabaseUrl(), { max: 1 });
const [sizeBefore] = await fullSql`
  SELECT html_bytes FROM artifact_revisions WHERE id = ${bigPage.revisionId}
`;
assert.ok(sizeBefore.html_bytes > 0 && sizeBefore.html_bytes < 1024);
// Leaves room for two more small pages, which count for 4 KB each.
await fullSql`
  UPDATE artifact_revisions SET html_bytes = ${limitBytes - 2 * 4096}
  WHERE id = ${bigPage.revisionId}
`;
await fullSql.end({ timeout: 5 });
const atOnce = await Promise.all(
  Array.from({ length: 5 }, () => publishToFull()),
);
assert.deepEqual(
  atOnce.map((response) => response.status).sort(),
  [201, 201, 507, 507, 507],
);
assert.equal((await reviseFull(bigPage.slug)).status, 507);
assert.match((await (await publishToFull()).json()).error, /200 MB/);
await fetch(`${base}/api/artifacts/${bigPage.slug}`, {
  method: 'DELETE',
  headers: authHeaders(fullKey),
});
const roomAgain = await publishToFull();
assert.equal(roomAgain.status, 201);

// Text next to the HTML cannot be used to store more.
const longText = 'x'.repeat(20_001);
assert.equal((await publishToFull({ description: longText })).status, 400);
const { result: reviewed } = await roomAgain.json();
const longComment = await sendHtml(`/api/artifacts/${reviewed.slug}/threads`, {
  title: 'Long',
  body: longText,
});
assert.equal(longComment.status, 400);
assert.match((await longComment.json()).error, /20,000 characters/);

console.log('backend api ok');

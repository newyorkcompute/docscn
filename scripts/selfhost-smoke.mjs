import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

// Starts selfhost/compose.yml, publishes a private artifact, recreates every
// container, and checks that the account and the artifact are still there.
// Expects the image to exist: docker build -t ghcr.io/newyorkcompute/docscn .

const base = process.env.DOCSCN_PUBLIC_URL ?? 'http://localhost:3000';
const marker = `selfhost-${Date.now()}`;
const credentials = {
  email: `${marker}@docscn.local`,
  password: 'selfhost-smoke-password',
};

function compose(...args) {
  const result = spawnSync(
    'docker',
    ['compose', '-f', 'selfhost/compose.yml', ...args],
    { stdio: 'inherit' },
  );

  assert.equal(result.status, 0, `docker compose ${args.join(' ')} failed`);
}

async function request(path, { cookie, body } = {}) {
  const response = await fetch(`${base}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      origin: base,
      // A kept-alive connection would not survive the restart.
      connection: 'close',
      ...(cookie ? { cookie } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  assert.ok(response.ok, `${path} returned ${response.status}`);

  return response;
}

async function getCookie(path, body) {
  const response = await request(path, { body });

  return response.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');
}

compose('up', '-d', '--wait');

const page = await (await request('/')).text();
const stylesheet = page.match(/\/_next\/static\/[^"]+\.css/)?.[0];
assert.ok(stylesheet, 'The home page has no stylesheet.');
await request(stylesheet);
await request('/artifacts/html-effectiveness-code-approaches');

// Strangers cannot publish unless the operator allows it.
const anonymous = await fetch(`${base}/api/artifacts`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: '{}',
});
assert.equal(anonymous.status, 401);

const cookie = await getCookie('/api/auth/sign-up/email', {
  ...credentials,
  name: 'Self-host smoke',
});
const { result } = await (
  await request('/api/artifacts', {
    cookie,
    body: {
      title: marker,
      description: 'Self-host smoke test',
      html: `<!doctype html><html><body>${marker}</body></html>`,
      visibility: 'private',
      authorName: 'Self-host smoke',
      source: 'cli',
      kind: 'custom-html',
    },
  })
).json();
const artifactPath = `/api/artifacts/${result.slug}`;

assert.equal((await fetch(`${base}${artifactPath}`)).ok, false);

compose('down');
compose('up', '-d', '--wait');

const newCookie = await getCookie('/api/auth/sign-in/email', credentials);

for (const session of [cookie, newCookie]) {
  const artifact = await (
    await request(artifactPath, { cookie: session })
  ).text();

  assert.ok(
    artifact.includes(`<body>${marker}`),
    'The artifact lost its HTML.',
  );
}

console.log('Self-host smoke test passed.');

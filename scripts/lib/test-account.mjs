import assert from 'node:assert/strict';

async function jsonFetch(url, init = {}) {
  const response = await fetch(url, init);
  const payload = await response.json().catch(() => null);

  assert.ok(
    response.ok,
    `${url} failed ${response.status}: ${JSON.stringify(payload)}`,
  );

  return { response, payload };
}

async function createSignedInUser(base, name) {
  const slug = name.toLowerCase().replaceAll(' ', '-');
  const signUp = await jsonFetch(`${base}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({
      email: `${slug}-${Date.now()}@docscn.local`,
      password: `${slug}-password`,
      name,
    }),
  });
  const setCookie =
    signUp.response.headers.getSetCookie?.() ??
    [signUp.response.headers.get('set-cookie')].filter(Boolean);

  return setCookie.map((value) => value.split(';')[0]).join('; ');
}

/** Signs up a new account and returns an API key from the CLI login flow. */
export async function createTestApiKey(base, name) {
  const cookie = await createSignedInUser(base, name);
  const start = await jsonFetch(`${base}/api/cli/auth/start`, {
    method: 'POST',
  });

  await jsonFetch(`${base}/api/cli/auth/approve`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie, origin: base },
    body: JSON.stringify({ userCode: start.payload.userCode }),
  });

  const poll = await jsonFetch(`${base}/api/cli/auth/poll`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ deviceCode: start.payload.deviceCode }),
  });

  assert.equal(poll.payload.status, 'approved');
  assert.ok(poll.payload.token, 'poll response should include a token');

  return poll.payload.token;
}

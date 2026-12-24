import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outfile = join(root, '.cache/social-sign-in-unit.mjs');

mkdirSync(dirname(outfile), { recursive: true });

await build({
  entryPoints: [join(root, 'apps/web/src/lib/social-sign-in.ts')],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
});

const { getEnabledSocialProviders, getSocialAuthOptions } = await import(
  outfile
);

for (const key of [
  'GITHUB_CLIENT_ID',
  'GITHUB_CLIENT_SECRET',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
]) {
  delete process.env[key];
}

assert.deepEqual(getEnabledSocialProviders(), []);
assert.deepEqual(getSocialAuthOptions().socialProviders, {});

process.env.GOOGLE_CLIENT_ID = 'google-id-without-secret';
process.env.GITHUB_CLIENT_ID = 'github-id';
process.env.GITHUB_CLIENT_SECRET = 'github-secret';

assert.deepEqual(getEnabledSocialProviders(), [
  { id: 'github', name: 'GitHub' },
]);

const origin = 'http://localhost:3000';
const password = 'docscn-unit-password';

// Stands in for GitHub: whoever "authorizes" next is this profile.
let githubUser;
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);

  if (url === 'https://github.com/login/oauth/access_token') {
    return Response.json({ access_token: 'gh-token', token_type: 'bearer' });
  }
  if (url === 'https://api.github.com/user') {
    return Response.json({
      id: githubUser.id,
      login: 'octo',
      name: 'Octo',
      email: null,
    });
  }
  if (url === 'https://api.github.com/user/emails') {
    return Response.json([
      {
        email: githubUser.email,
        primary: true,
        verified: githubUser.verified,
      },
    ]);
  }
  return realFetch(input, init);
};

function createApp() {
  const db = { user: [], session: [], account: [], verification: [] };
  const auth = betterAuth({
    baseURL: origin,
    secret: 'docscn-unit-secret-with-at-least-32-characters',
    database: memoryAdapter(db),
    emailAndPassword: { enabled: true },
    logger: { disabled: true },
    rateLimit: { enabled: false },
    ...getSocialAuthOptions(),
  });

  async function post(path, body, cookie) {
    const response = await auth.handler(
      new Request(`${origin}/api/auth${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin,
          ...(cookie ? { cookie } : {}),
        },
        body: JSON.stringify(body),
      }),
    );
    assert.equal(response.status, 200, `${path} returned ${response.status}`);
    return response;
  }

  function cookiesOf(response) {
    return response.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ');
  }

  return {
    db,
    async signUp(email) {
      return cookiesOf(
        await post('/sign-up/email', { email, password, name: 'Pat' }),
      );
    },
    async github(profile, { cookie } = {}) {
      githubUser = profile;
      const started = await post(
        cookie ? '/link-social' : '/sign-in/social',
        {
          provider: 'github',
          callbackURL: '/dashboard',
          errorCallbackURL: '/sign-in',
        },
        cookie,
      );
      const { url } = await started.json();
      const callback = new URL(`${origin}/api/auth/callback/github`);
      callback.searchParams.set('code', 'code');
      callback.searchParams.set(
        'state',
        new URL(url).searchParams.get('state'),
      );
      const response = await auth.handler(
        new Request(callback, {
          headers: {
            cookie: [cookie, cookiesOf(started)].filter(Boolean).join('; '),
          },
        }),
      );
      const location = new URL(response.headers.get('location'), origin);
      return {
        path: location.pathname,
        error: location.searchParams.get('error'),
        signedIn: /session_token=[^;]/.test(cookiesOf(response)),
      };
    },
  };
}

const email = 'pat@example.com';
const verified = { id: 1, email, verified: true };

{
  const app = createApp();
  const result = await app.github(verified);
  assert.deepEqual(result, { path: '/dashboard', error: null, signedIn: true });
  assert.equal(app.db.user[0].emailVerified, true);
  assert.notEqual(app.db.account[0].accessToken, 'gh-token');

  // A returning user keeps access even if their GitHub email changed.
  const again = await app.github({
    id: 1,
    email: 'new@x.com',
    verified: false,
  });
  assert.equal(again.signedIn, true);
  assert.equal(app.db.user.length, 1);
  assert.equal(app.db.user[0].email, email);
}

{
  const app = createApp();
  const result = await app.github({ ...verified, verified: false });
  assert.equal(result.error, 'email_not_verified');
  assert.equal(result.signedIn, false);
  assert.equal(app.db.user.length, 0);
  assert.equal(app.db.account.length, 0);
}

{
  // Someone registered the address first, without proving that they own it.
  const app = createApp();
  const cookie = await app.signUp(email);
  const result = await app.github(verified);
  assert.equal(result.error, 'account_not_linked');
  assert.equal(result.signedIn, false);
  assert.equal(app.db.user[0].emailVerified, false);
  assert.equal(app.db.account.length, 1);

  // A signed-in holder cannot verify with someone else's or unverified email.
  const other = await app.github(
    { id: 2, email: 'other@example.com', verified: true },
    { cookie },
  );
  assert.equal(other.error, 'email_does_not_match');
  const unproven = await app.github(
    { ...verified, verified: false },
    { cookie },
  );
  assert.equal(unproven.error, 'email_not_verified');
  assert.equal(app.db.user[0].emailVerified, false);
  assert.equal(app.db.account.length, 1);

  const connected = await app.github(verified, { cookie });
  assert.equal(connected.error, null);
  assert.equal(app.db.user[0].emailVerified, true);
  assert.equal(app.db.account.length, 2);
  assert.equal((await app.github(verified)).signedIn, true);
}

{
  const app = createApp();
  await app.signUp(email);
  app.db.user[0].emailVerified = true;
  const unproven = await app.github({ ...verified, verified: false });
  assert.equal(unproven.error, 'account_not_linked');
  assert.equal((await app.github(verified)).signedIn, true);
  assert.equal(app.db.user.length, 1);
}

console.log('social-sign-in unit ok');

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  auth,
  UnauthorizedError,
} from '@modelcontextprotocol/sdk/client/auth.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import postgres from 'postgres';

const base = process.env.DOCSCN_TEST_URL ?? 'http://localhost:3000';
const mcpUrl = `${base}/mcp`;
const redirectUrl = 'http://localhost:33418/callback';
const password = 'mcp-hosted-password';
const html =
  '<!doctype html><html><body><h1>Hosted MCP artifact</h1></body></html>';

function send(path, { cookie, body, headers, ...init } = {}) {
  return fetch(new URL(path, base), {
    redirect: 'manual',
    method: body ? 'POST' : 'GET',
    ...init,
    headers: {
      origin: base,
      ...(cookie ? { cookie } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
      // Sign-ups and registrations are limited per IP.
      'x-forwarded-for': `mcp-hosted-${randomUUID()}`,
      ...headers,
    },
    body: body && JSON.stringify(body),
  });
}

async function signUp(name) {
  const response = await send('/api/auth/sign-up/email', {
    body: { email: `${name}-${Date.now()}@docscn.local`, password, name },
  });
  assert.equal(response.status, 200, await response.clone().text());

  return response.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');
}

/** What an MCP client app keeps between steps. */
function createApp(name) {
  const saved = {};

  return {
    saved,
    redirectUrl,
    clientMetadata: {
      client_name: name,
      redirect_uris: [redirectUrl],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    },
    clientInformation: () => saved.client,
    saveClientInformation: (client) => void (saved.client = client),
    tokens: () => saved.tokens,
    saveTokens: (tokens) => void (saved.tokens = tokens),
    codeVerifier: () => saved.verifier,
    saveCodeVerifier: (verifier) => void (saved.verifier = verifier),
    redirectToAuthorization: (url) => void (saved.authorizationUrl = url),
  };
}

async function connect(options) {
  const client = new Client({ name: 'mcp-hosted-test', version: '0.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(mcpUrl), options),
  );

  return client;
}

/** Opens the app's link in a signed-in browser and answers the question there. */
async function answerConsent(app, cookie, accept) {
  const authorize = await send(app.saved.authorizationUrl, { cookie });
  // Better Auth answers `fetch` with the next address instead of a redirect.
  const consentUrl = new URL((await authorize.json()).url, base);
  assert.equal(consentUrl.pathname, '/oauth/consent');

  const page = await send(consentUrl, { cookie });
  assert.match(await page.text(), new RegExp(app.clientMetadata.client_name));

  const consent = await send('/api/auth/oauth2/consent', {
    cookie,
    body: { accept, oauth_query: consentUrl.search.slice(1) },
  });
  assert.equal(consent.status, 200, await consent.clone().text());

  return new URL((await consent.json()).url);
}

async function connectApp(app, cookie) {
  app.saved.tokens = undefined;
  await assert.rejects(connect({ authProvider: app }), UnauthorizedError);
  const callback = await answerConsent(app, cookie, true);
  assert.equal(callback.origin + callback.pathname, redirectUrl);
  await auth(app, {
    serverUrl: mcpUrl,
    authorizationCode: callback.searchParams.get('code'),
  });
  assert.ok(app.saved.tokens.refresh_token);

  return connect({ authProvider: app });
}

async function callTool(client, name, args = {}) {
  const result = await client.callTool({ name, arguments: args });
  assert.ok(!result.isError, `${name}: ${result.content[0].text}`);

  return JSON.parse(result.content[0].text);
}

function postMcp(token, cookie) {
  return send('/mcp', {
    cookie,
    headers: {
      accept: 'application/json, text/event-stream',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
  });
}

function refresh(app, refreshToken) {
  return fetch(`${base}/api/auth/oauth2/token`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: app.saved.client.client_id,
      resource: mcpUrl,
    }),
  });
}

async function readDatabaseUrl() {
  const env = await readFile('.env.local', 'utf8').catch(() => '');
  return (
    process.env.DATABASE_URL ??
    env.match(/^\s*DATABASE_URL\s*=\s*(.+?)\s*$/m)?.[1]
  );
}

const cookie = await signUp('mcp-owner');
const otherCookie = await signUp('mcp-other');

// Without a token the server says where to sign in. Cookies do not count.
for (const response of [
  await postMcp(),
  await postMcp('docscn_sk_wrong'),
  await postMcp(undefined, cookie),
]) {
  assert.equal(response.status, 401);
  assert.match(
    response.headers.get('www-authenticate'),
    /resource_metadata=".+\/\.well-known\/oauth-protected-resource\/mcp"/,
  );
}

// Anyone can register an app, so what they send has to stay small.
const hugeApp = await send('/api/auth/oauth2/register', {
  body: { client_name: 'x'.repeat(9000), redirect_uris: [redirectUrl] },
});
assert.equal(hugeApp.status, 413);
for (const redirectUri of [
  'javascript:alert(1)',
  'javascript://a/%0aalert(1)',
]) {
  const scriptApp = await send('/api/auth/oauth2/register', {
    body: { client_name: 'Script', redirect_uris: [redirectUri] },
  });
  assert.equal(scriptApp.status, 400, redirectUri);
}

// Refusing sends the person back to the app without access.
const refused = createApp('Refused app');
await assert.rejects(connect({ authProvider: refused }), UnauthorizedError);
const refusal = await answerConsent(refused, cookie, false);
assert.equal(refusal.searchParams.get('error'), 'access_denied');
assert.equal(refusal.searchParams.get('code'), null);

// The whole loop through a real MCP client
const app = createApp('Test app');
const client = await connectApp(app, cookie);
const { tools } = await client.listTools();
const toolNames = tools.map((tool) => tool.name);
assert.ok(toolNames.includes('publish_artifact'));
assert.ok(
  !toolNames.includes('claim_artifacts'),
  'claim receipts are local files, so the hosted server cannot use them',
);

const me = await callTool(client, 'get_me');
assert.equal(me.kind, 'oauth');
assert.equal(me.name, 'mcp-owner');

const published = await callTool(client, 'publish_artifact', {
  title: 'Hosted MCP artifact',
  description: 'Published through the hosted MCP server.',
  html,
  visibility: 'private',
});
assert.ok(published.url.startsWith(`${base}/artifacts/`));
const target = { artifactIdOrSlug: published.slug };
assert.equal((await send(`/api/artifacts/${published.slug}`)).status, 404);

const thread = await callTool(client, 'create_thread', {
  ...target,
  title: 'Heading',
  body: 'Make it shorter.',
});
assert.equal(thread.comments[0].role, 'agent');
await callTool(client, 'add_comment', { threadId: thread.id, body: 'On it.' });
const feedback = await callTool(client, 'get_feedback', target);
assert.equal(feedback.bundle.openThreads.length, 1);
await callTool(client, 'submit_revision', {
  ...target,
  html: html.replace('Hosted MCP artifact', 'Shorter'),
  summary: 'Shorter heading.',
  resolvedThreadIds: [thread.id],
});
const revised = await callTool(client, 'get_artifact', target);
assert.equal(revised.artifact.revisions.length, 2);
assert.equal(revised.threads[0].status, 'resolved');
await callTool(client, 'share_artifact', {
  ...target,
  email: 'reviewer@example.com',
});
assert.equal(
  (await callTool(client, 'list_artifact_shares', target)).shares.length,
  1,
);
await callTool(client, 'remove_artifact_share', {
  ...target,
  email: 'reviewer@example.com',
});
await callTool(client, 'update_artifact_visibility', {
  ...target,
  visibility: 'unlisted',
});
assert.deepEqual((await callTool(client, 'list_handoffs')).handoffs, []);

// Another account's app gets no owner access
const otherClient = await connectApp(createApp('Other app'), otherCookie);
const denied = await otherClient.callTool({
  name: 'submit_revision',
  arguments: { ...target, html, summary: 'Not mine.' },
});
assert.equal(denied.isError, true);

// The token is only for the MCP server
const accessToken = app.saved.tokens.access_token;
assert.equal(
  (
    await send('/api/me', {
      headers: { authorization: `Bearer ${accessToken}` },
    })
  ).status,
  401,
);

// A batch cannot ask for a hundred pages at once.
const batch = (length) =>
  send('/mcp', {
    headers: {
      authorization: `Bearer ${accessToken}`,
      accept: 'application/json, text/event-stream',
    },
    body: Array.from({ length }, (_, id) => ({
      jsonrpc: '2.0',
      id,
      method: 'ping',
    })),
  });
assert.equal((await batch(10)).status, 200);
assert.equal((await batch(11)).status, 400);

// The app stays connected after the person signs out of the website
const signOut = await send('/api/auth/sign-out', { cookie, body: {} });
assert.equal(signOut.status, 200);
assert.equal((await postMcp(accessToken)).status, 200);
const refreshed = await refresh(app, app.saved.tokens.refresh_token);
assert.equal(refreshed.status, 200, await refreshed.clone().text());
const newTokens = await refreshed.json();
assert.equal((await postMcp(newTokens.access_token)).status, 200);

// Disconnecting works at once, also for a token that has not expired
const signIn = await send('/api/auth/sign-in/email', {
  body: { email: me.email, password },
});
assert.equal(signIn.status, 200);
const newCookie = signIn.headers
  .getSetCookie()
  .map((value) => value.split(';')[0])
  .join('; ');
const sql = postgres(await readDatabaseUrl(), { max: 1 });
const [consent] = await sql`
  SELECT id FROM oauth_consent WHERE client_id = ${app.saved.client.client_id}
`;
await sql.end({ timeout: 5 });
const appPath = `/api/connected-apps/${consent.id}`;
const remove = (path, sessionCookie) =>
  send(path, { method: 'DELETE', cookie: sessionCookie });
assert.equal((await remove(appPath)).status, 401);
assert.equal((await remove(appPath, otherCookie)).status, 404);
assert.equal((await remove(appPath, newCookie)).status, 200);
assert.equal((await postMcp(newTokens.access_token)).status, 401);
const deadRefresh = await refresh(app, newTokens.refresh_token);
assert.equal(deadRefresh.status, 400);
assert.equal((await deadRefresh.json()).error, 'invalid_grant');

// Connecting again does not bring the old token back
await sleep(1100);
await connectApp(app, newCookie);
assert.equal((await postMcp(app.saved.tokens.access_token)).status, 200);
assert.equal((await postMcp(newTokens.access_token)).status, 401);

// Clients that cannot sign in can use an API key
const created = await send('/api/api-keys', {
  cookie: newCookie,
  body: { name: 'Hosted MCP' },
});
assert.equal(created.status, 201, await created.clone().text());
const { token: apiKey } = await created.json();
const keyClient = await connect({
  requestInit: { headers: { authorization: `Bearer ${apiKey}` } },
});
assert.equal((await callTool(keyClient, 'get_me')).kind, 'api-key');

console.log('hosted mcp integration ok');

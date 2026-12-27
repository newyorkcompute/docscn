import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const configDir = await mkdtemp(join(tmpdir(), 'docscn-cli-unit-'));
process.env.DOCSCN_CONFIG_DIR = configDir;

const cliPackageVersion = JSON.parse(
  readFileSync(
    new URL('../packages/cli/package.json', import.meta.url),
    'utf8',
  ),
).version;

const {
  findProfileForHost,
  getConfigPath,
  normalizeHost,
  readCliConfig,
  getAnonymousClaimReceipts,
  removeAnonymousClaimReceipts,
  saveAnonymousClaimReceipt,
  saveDefaultProfile,
} = await import('../dist/packages/cli/src/lib/config.js');
const {
  docscnCliVersion,
  getArtifactFeedbackFromCli,
  getArtifactFromCli,
  getCliHelp,
  getTemplateFromCli,
  listTemplatesFromCli,
  loginFromCli,
  publishArtifactFromCli,
  runDocscnCli,
  shareArtifactFromCli,
} = await import('../dist/packages/cli/src/lib/cli.js');

assert.equal(docscnCliVersion, cliPackageVersion);

function captureLogs(callback) {
  const originalLog = console.log;
  const messages = [];

  console.log = (...args) => {
    messages.push(args.join(' '));
  };

  return Promise.resolve(callback())
    .then(() => messages)
    .finally(() => {
      console.log = originalLog;
    });
}

async function assertRejectsWith(callback, match) {
  await assert.rejects(callback, match);
}

assert.equal(
  normalizeHost('http://localhost:3000///'),
  'http://localhost:3000',
);
assert.equal(
  getConfigPath(),
  join(configDir, '.docscn', 'config.json'),
  'config path should respect DOCSCN_CONFIG_DIR',
);

assert.equal(await readCliConfig(), undefined);

await saveDefaultProfile({
  apiKey: 'docscn_sk_unit',
  host: 'http://localhost:3000/',
});

const savedConfig = await readCliConfig();
const configText = await readFile(getConfigPath(), 'utf8');

assert.equal(savedConfig.defaultHost, 'http://localhost:3000');
assert.equal(savedConfig.profiles.default.apiKey, 'docscn_sk_unit');
assert.equal(
  JSON.parse(configText).profiles.default.host,
  'http://localhost:3000',
);
assert.equal(
  findProfileForHost(savedConfig, 'http://localhost:3000')?.apiKey,
  'docscn_sk_unit',
);

await saveAnonymousClaimReceipt('http://localhost:3000', {
  artifactId: 'artifact-anon-unit',
  slug: 'anonymous-unit',
  title: 'Anonymous unit',
  claimToken: 'docscn_claim_unit',
  createdAt: new Date().toISOString(),
});
assert.equal(
  (await getAnonymousClaimReceipts('http://localhost:3000')).length,
  1,
);
await removeAnonymousClaimReceipts('http://localhost:3000', [
  'artifact-anon-unit',
]);
assert.equal(
  (await getAnonymousClaimReceipts('http://localhost:3000')).length,
  0,
);

const help = getCliHelp();
assert.match(help, /docscn login/);
assert.match(help, /docscn artifact get/);
assert.match(help, /docscn artifact feedback/);
assert.match(help, /docscn share/);
assert.match(help, /docscn revise/);
assert.match(help, /docscn update/);
assert.match(help, /docscn template list/);
assert.match(help, /docscn template get/);
assert.match(help, /https:\/\/docscn\.ai/);

const templateServer = createServer((request, response) => {
  if (request.url === '/examples/artifacts/templates.json') {
    response.setHeader('content-type', 'application/json');
    response.end(
      JSON.stringify({
        schemaVersion: 1,
        repository: 'https://github.com/newyorkcompute/docscn',
        templatesRoot: 'examples/artifacts',
        categories: [
          {
            id: 'docscn-starters',
            title: 'docscn starters',
            description: 'Starter templates',
          },
        ],
        templates: [
          {
            id: 'minimal',
            title: 'Minimal publish test',
            description: 'Smallest useful artifact.',
            kind: 'custom-html',
            filename: 'minimal.html',
            category: 'docscn-starters',
          },
        ],
      }),
    );
    return;
  }

  if (request.url === '/examples/artifacts/minimal.html') {
    response.setHeader('content-type', 'text/html');
    response.end('<html><body>minimal template</body></html>');
    return;
  }

  response.statusCode = 404;
  response.end('not found');
});
await new Promise((resolve) => templateServer.listen(0, '127.0.0.1', resolve));

const previousTemplateRawBase = process.env.DOCSCN_TEMPLATE_RAW_BASE;
const templateServerAddress = templateServer.address();
process.env.DOCSCN_TEMPLATE_RAW_BASE = `http://127.0.0.1:${templateServerAddress.port}`;

try {
  const templateLogs = await captureLogs(() => listTemplatesFromCli([]));
  assert.ok(templateLogs.join('\n').includes('minimal'));

  const templatePath = join(configDir, 'minimal-template.html');
  await captureLogs(() =>
    getTemplateFromCli(['minimal', '--output', templatePath]),
  );
  assert.match(await readFile(templatePath, 'utf8'), /minimal template/);
} finally {
  if (previousTemplateRawBase) {
    process.env.DOCSCN_TEMPLATE_RAW_BASE = previousTemplateRawBase;
  } else {
    delete process.env.DOCSCN_TEMPLATE_RAW_BASE;
  }
  await new Promise((resolve) => templateServer.close(resolve));
}

await assertRejectsWith(
  () => publishArtifactFromCli(['--host', 'http://example.test']),
  /Missing artifact HTML file path/,
);

const previousKey = process.env.DOCSCN_API_KEY;
delete process.env.DOCSCN_API_KEY;
await assertRejectsWith(
  () =>
    publishArtifactFromCli([
      'artifact.html',
      '--host',
      'http://unconfigured.example',
      '--visibility',
      'private',
    ]),
  /Anonymous publish only supports unlisted artifacts/,
);
if (previousKey) {
  process.env.DOCSCN_API_KEY = previousKey;
}

const htmlPath = join(configDir, 'bad.txt');
await writeFile(htmlPath, 'not html');
await assertRejectsWith(
  () => publishArtifactFromCli([htmlPath, '--host', 'http://localhost:3000']),
  /self-contained HTML/,
);

const goodHtmlPath = join(configDir, 'artifact.html');
await writeFile(goodHtmlPath, '<html><body>hello docscn</body></html>');
const cliPublishServer = createServer(async (request, response) => {
  if (request.url === '/api/artifacts' && request.method === 'POST') {
    assert.equal(request.headers.authorization, undefined);
    const chunks = [];
    for await (const chunk of request) {
      chunks.push(chunk);
    }
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    assert.equal(body.title, 'CLI JSON unit');
    assert.equal(body.visibility, 'unlisted');
    response.statusCode = 201;
    response.setHeader('content-type', 'application/json');
    response.end(
      JSON.stringify({
        result: {
          artifactId: 'artifact-json-unit',
          slug: 'cli-json-unit',
          url: '/artifacts/cli-json-unit',
          revisionId: 'revision-json-unit',
          claimToken: 'docscn_claim_json_unit',
        },
      }),
    );
    return;
  }

  if (request.url === '/api/artifacts/cli-json-unit') {
    assert.equal(request.headers.authorization, undefined);
    response.setHeader('content-type', 'application/json');
    response.end(
      JSON.stringify({
        artifact: {
          id: 'artifact-json-unit',
          slug: 'cli-json-unit',
          currentRevisionId: 'revision-json-unit',
          metadata: { title: 'CLI JSON unit' },
        },
        threads: [],
      }),
    );
    return;
  }

  if (request.url === '/api/artifacts/cli-json-unit/feedback') {
    assert.equal(request.headers.authorization, undefined);
    response.setHeader('content-type', 'application/json');
    response.end(
      JSON.stringify({
        bundle: {
          artifact: { id: 'artifact-json-unit', title: 'CLI JSON unit' },
          revision: { id: 'revision-json-unit', version: 1 },
          openThreads: [],
        },
        prompt: 'No feedback yet.',
      }),
    );
    return;
  }

  response.statusCode = 404;
  response.end('not found');
});
await new Promise((resolve) =>
  cliPublishServer.listen(0, '127.0.0.1', resolve),
);
const cliPublishAddress = cliPublishServer.address();
const cliPublishHost = `http://127.0.0.1:${cliPublishAddress.port}`;

try {
  const publishLogs = await captureLogs(() =>
    runDocscnCli([
      'publish',
      goodHtmlPath,
      '--host',
      cliPublishHost,
      '--title',
      'CLI JSON unit',
      '--json',
    ]),
  );
  const published = JSON.parse(publishLogs.join('\n'));
  assert.equal(published.anonymous, true);
  assert.equal(published.claimReceiptSaved, true);
  assert.equal(published.url, `${cliPublishHost}/artifacts/cli-json-unit`);
  assert.deepEqual(published.nextCommands, [
    `docscn login --host ${cliPublishHost}`,
  ]);

  const artifactLogs = await captureLogs(() =>
    getArtifactFromCli(['cli-json-unit', '--host', cliPublishHost, '--json']),
  );
  assert.equal(
    JSON.parse(artifactLogs.join('\n')).artifact.id,
    published.artifactId,
  );

  const feedbackLogs = await captureLogs(() =>
    getArtifactFeedbackFromCli([
      'cli-json-unit',
      '--host',
      cliPublishHost,
      '--json',
    ]),
  );
  assert.equal(JSON.parse(feedbackLogs.join('\n')).prompt, 'No feedback yet.');
} finally {
  await new Promise((resolve) => cliPublishServer.close(resolve));
}

const cliAuthenticatedServer = createServer(async (request, response) => {
  assert.equal(request.headers.authorization, 'Bearer docscn_sk_unit');

  if (request.url === '/api/artifacts' && request.method === 'POST') {
    response.statusCode = 201;
    response.setHeader('content-type', 'application/json');
    response.end(
      JSON.stringify({
        result: {
          artifactId: 'artifact-auth-unit',
          slug: 'cli-auth-unit',
          url: '/artifacts/cli-auth-unit',
          revisionId: 'revision-auth-unit',
          claimToken: 'docscn_claim_should_not_save',
        },
      }),
    );
    return;
  }

  if (
    request.url === '/api/artifacts/revise-json-unit/revisions' &&
    request.method === 'POST'
  ) {
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ ok: true }));
    return;
  }

  response.statusCode = 404;
  response.end('not found');
});
await new Promise((resolve) =>
  cliAuthenticatedServer.listen(0, '127.0.0.1', resolve),
);
const cliAuthenticatedAddress = cliAuthenticatedServer.address();
const cliAuthenticatedHost = `http://127.0.0.1:${cliAuthenticatedAddress.port}`;

try {
  const authenticatedPublishLogs = await captureLogs(() =>
    runDocscnCli([
      'publish',
      goodHtmlPath,
      '--host',
      cliAuthenticatedHost,
      '--api-key',
      'docscn_sk_unit',
      '--title',
      'Authenticated JSON unit',
      '--json',
    ]),
  );
  const authenticatedPublish = JSON.parse(authenticatedPublishLogs.join('\n'));
  assert.equal(authenticatedPublish.anonymous, false);
  assert.equal(authenticatedPublish.claimReceiptSaved, false);

  const revisionLogs = await captureLogs(() =>
    runDocscnCli([
      'revise',
      'revise-json-unit',
      goodHtmlPath,
      '--host',
      cliAuthenticatedHost,
      '--api-key',
      'docscn_sk_unit',
      '--summary',
      'Exercise JSON response',
      '--json',
    ]),
  );
  assert.equal(JSON.parse(revisionLogs.join('\n')).ok, true);
} finally {
  await new Promise((resolve) => cliAuthenticatedServer.close(resolve));
}

// Login survives a rate-limited poll and a machine without a browser opener.
let loginPolls = 0;
let verificationUrl = 'http://127.0.0.1/cli/login?code=UNITCODE';
const cliLoginServer = createServer((request, response) => {
  response.setHeader('content-type', 'application/json');

  if (request.url === '/api/cli/auth/start') {
    response.end(
      JSON.stringify({
        deviceCode: 'docscn_dc_unit',
        userCode: 'UNITCODE',
        verificationUrl,
        expiresAt: new Date(Date.now() + 10_000).toISOString(),
        intervalSeconds: 0.05,
      }),
    );
    return;
  }

  loginPolls += 1;

  if (loginPolls === 1) {
    response.statusCode = 429;
    response.end(JSON.stringify({ error: 'Slow down.' }));
    return;
  }

  response.end(
    JSON.stringify({ status: 'approved', token: 'docscn_sk_login' }),
  );
});
await new Promise((resolve) => cliLoginServer.listen(0, '127.0.0.1', resolve));
const cliLoginHost = `http://127.0.0.1:${cliLoginServer.address().port}`;
const loginConfigDir = await mkdtemp(join(tmpdir(), 'docscn-cli-login-'));
const originalPath = process.env.PATH;
const originalConfigDir = process.env.DOCSCN_CONFIG_DIR;

try {
  process.env.PATH = loginConfigDir;
  process.env.DOCSCN_CONFIG_DIR = loginConfigDir;
  const loginLogs = await captureLogs(() =>
    loginFromCli(['--host', cliLoginHost]),
  );
  assert.equal(loginPolls, 2);
  assert.match(loginLogs.join('\n'), /Could not open a browser/);
  assert.match(loginLogs.join('\n'), /Saved docscn credentials/);

  verificationUrl = 'file:///Applications/Calculator.app';
  await assertRejectsWith(
    () => loginFromCli(['--host', cliLoginHost]),
    /not a web address/,
  );
} finally {
  process.env.PATH = originalPath;
  if (originalConfigDir === undefined) {
    delete process.env.DOCSCN_CONFIG_DIR;
  } else {
    process.env.DOCSCN_CONFIG_DIR = originalConfigDir;
  }
  await new Promise((resolve) => cliLoginServer.close(resolve));
}

await assertRejectsWith(
  () =>
    shareArtifactFromCli([
      'artifact-unit',
      '--host',
      'http://localhost:3000',
      '--email',
      'reviewer@example.com',
      '--role',
      'editor',
    ]),
  /Invalid role/,
);

const cliShareState = [];
const cliShareServer = createServer(async (request, response) => {
  if (request.headers.authorization !== 'Bearer docscn_sk_unit') {
    response.statusCode = 401;
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ error: 'Invalid API key.' }));
    return;
  }

  if (request.url === '/api/artifacts/artifact-unit/shares') {
    response.setHeader('content-type', 'application/json');

    if (request.method === 'GET') {
      response.end(JSON.stringify({ shares: cliShareState }));
      return;
    }

    const chunks = [];
    for await (const chunk of request) {
      chunks.push(chunk);
    }
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');

    if (request.method === 'POST') {
      const share = {
        id: 'share-cli-unit',
        artifactId: 'artifact-unit',
        email: body.email,
        role: body.role,
        createdAt: new Date().toISOString(),
      };
      cliShareState.splice(0, cliShareState.length, share);
      response.statusCode = 201;
      response.end(JSON.stringify({ share }));
      return;
    }

    if (request.method === 'DELETE') {
      cliShareState.splice(0, cliShareState.length);
      response.end(JSON.stringify({ ok: true }));
      return;
    }
  }

  response.statusCode = 404;
  response.end('not found');
});
await new Promise((resolve) => cliShareServer.listen(0, '127.0.0.1', resolve));
const cliShareAddress = cliShareServer.address();
const cliShareHost = `http://127.0.0.1:${cliShareAddress.port}`;

try {
  const addShareLogs = await captureLogs(() =>
    shareArtifactFromCli([
      'artifact-unit',
      '--host',
      cliShareHost,
      '--api-key',
      'docscn_sk_unit',
      '--email',
      'Reviewer@Example.com',
      '--role',
      'commenter',
    ]),
  );
  assert.match(addShareLogs.join('\n'), /reviewer@example.com as commenter/);

  const listShareLogs = await captureLogs(() =>
    shareArtifactFromCli([
      'artifact-unit',
      '--host',
      cliShareHost,
      '--api-key',
      'docscn_sk_unit',
      '--role',
      'editor',
    ]),
  );
  assert.match(listShareLogs.join('\n'), /reviewer@example.com {2}commenter/);

  const removeShareLogs = await captureLogs(() =>
    shareArtifactFromCli([
      'artifact-unit',
      '--host',
      cliShareHost,
      '--api-key',
      'docscn_sk_unit',
      '--email',
      'reviewer@example.com',
      '--remove',
      '--role',
      'editor',
    ]),
  );
  assert.match(removeShareLogs.join('\n'), /Removed reviewer@example.com/);
} finally {
  await new Promise((resolve) => cliShareServer.close(resolve));
}

const logs = await captureLogs(() => runDocscnCli(['help']));
assert.ok(logs.join('\n').includes('Host, share, and collaborate'));

const versionLogs = await captureLogs(() => runDocscnCli(['version']));
assert.match(
  versionLogs.join('\n'),
  new RegExp(`docscn ${cliPackageVersion.replaceAll('.', '\\.')}`),
);

const updateAssetName = `docscn-${process.platform}-${
  process.arch === 'x64' ? 'x64' : process.arch
}`;
const replacementBinary = Buffer.from(
  '#!/usr/bin/env bash\nprintf "docscn 9.9.9\\n"\n',
);
const replacementChecksum = createHash('sha256')
  .update(replacementBinary)
  .digest('hex');
const releaseServer = createServer((request, response) => {
  if (request.url === '/latest') {
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ tag_name: 'v9.9.9' }));
    return;
  }

  if (request.url === `/download/${updateAssetName}`) {
    response.setHeader('content-type', 'application/octet-stream');
    response.end(replacementBinary);
    return;
  }

  if (request.url === '/download/SHA256SUMS') {
    response.setHeader('content-type', 'text/plain');
    response.end(`${replacementChecksum}  ${updateAssetName}\n`);
    return;
  }

  response.statusCode = 404;
  response.end('not found');
});
await new Promise((resolve) => releaseServer.listen(0, '127.0.0.1', resolve));
const releaseAddress = releaseServer.address();
const releaseBaseUrl = `http://127.0.0.1:${releaseAddress.port}`;
const updateBinaryPath = join(configDir, 'docscn-current');
const previousReleaseMetadataUrl = process.env.DOCSCN_RELEASE_METADATA_URL;
const previousReleaseDownloadBaseUrl =
  process.env.DOCSCN_RELEASE_DOWNLOAD_BASE_URL;
const previousUpdateBinaryPath = process.env.DOCSCN_UPDATE_BINARY_PATH;

try {
  await writeFile(updateBinaryPath, 'old docscn binary');
  process.env.DOCSCN_RELEASE_METADATA_URL = `${releaseBaseUrl}/latest`;
  process.env.DOCSCN_RELEASE_DOWNLOAD_BASE_URL = `${releaseBaseUrl}/download`;
  process.env.DOCSCN_UPDATE_BINARY_PATH = updateBinaryPath;

  const updateCheckLogs = await captureLogs(() =>
    runDocscnCli(['update', '--check']),
  );
  assert.match(updateCheckLogs.join('\n'), /9\.9\.9 is available/);
  assert.equal(await readFile(updateBinaryPath, 'utf8'), 'old docscn binary');

  const updateLogs = await captureLogs(() => runDocscnCli(['update']));
  assert.match(updateLogs.join('\n'), /Updated docscn/);
  assert.deepEqual(await readFile(updateBinaryPath), replacementBinary);
} finally {
  if (previousReleaseMetadataUrl) {
    process.env.DOCSCN_RELEASE_METADATA_URL = previousReleaseMetadataUrl;
  } else {
    delete process.env.DOCSCN_RELEASE_METADATA_URL;
  }

  if (previousReleaseDownloadBaseUrl) {
    process.env.DOCSCN_RELEASE_DOWNLOAD_BASE_URL =
      previousReleaseDownloadBaseUrl;
  } else {
    delete process.env.DOCSCN_RELEASE_DOWNLOAD_BASE_URL;
  }

  if (previousUpdateBinaryPath) {
    process.env.DOCSCN_UPDATE_BINARY_PATH = previousUpdateBinaryPath;
  } else {
    delete process.env.DOCSCN_UPDATE_BINARY_PATH;
  }

  await new Promise((resolve) => releaseServer.close(resolve));
}

await assertRejectsWith(
  () => runDocscnCli(['not-a-command']),
  /Unknown command/,
);

await assertRejectsWith(
  () =>
    publishArtifactFromCli([
      goodHtmlPath,
      '--host',
      'http://localhost:3000',
      '--visibility',
      'not-a-visibility',
    ]),
  /Invalid visibility/,
);

await assertRejectsWith(
  () =>
    publishArtifactFromCli([
      goodHtmlPath,
      '--host',
      'http://localhost:3000',
      '--kind',
      'not-a-kind',
    ]),
  /Invalid kind/,
);

await assertRejectsWith(
  () => getArtifactFromCli(['--host', 'http://localhost:3000']),
  /Missing artifact id or slug/,
);

const whoamiServer = createServer((request, response) => {
  if (request.url === '/api/me') {
    response.setHeader('content-type', 'application/json');
    response.end(
      JSON.stringify({
        principal: {
          userId: 'user-whoami-unit',
          name: 'CLI Whoami Unit',
          apiKeyId: 'key-whoami-unit',
          kind: 'api-key',
        },
      }),
    );
    return;
  }

  response.statusCode = 404;
  response.end('not found');
});
await new Promise((resolve) => whoamiServer.listen(0, '127.0.0.1', resolve));
const whoamiAddress = whoamiServer.address();
const whoamiHost = `http://127.0.0.1:${whoamiAddress.port}`;

try {
  const whoamiLogs = await captureLogs(() =>
    runDocscnCli([
      'whoami',
      '--host',
      whoamiHost,
      '--api-key',
      'docscn_sk_unit',
    ]),
  );
  assert.match(whoamiLogs.join('\n'), /CLI Whoami Unit/);
  assert.match(whoamiLogs.join('\n'), /Principal: api-key/);
} finally {
  await new Promise((resolve) => whoamiServer.close(resolve));
}

// handoff watch runs the agent command and reports what happened.
const handoffRequests = [];
let queuedHandoffs = [];
const handoffServer = createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) {
    chunks.push(chunk);
  }
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  response.setHeader('content-type', 'application/json');

  if (request.url === '/api/handoffs') {
    response.end(JSON.stringify({ handoffs: queuedHandoffs }));
    return;
  }

  handoffRequests.push({ method: request.method, url: request.url, body });

  if (request.url.endsWith('/claim')) {
    const [handoff] = queuedHandoffs;
    queuedHandoffs = [];
    response.end(
      JSON.stringify({
        task: {
          handoff,
          artifact: handoff.artifact,
          prompt: 'Make it blue.',
          html: '<html><body>old</body></html>',
        },
      }),
    );
    return;
  }

  response.end(JSON.stringify({ revision: { version: 2 }, handoff: {} }));
});
await new Promise((resolve) => handoffServer.listen(0, '127.0.0.1', resolve));

const fakeAgentPath = join(configDir, 'fake-agent.mjs');
await writeFile(
  fakeAgentPath,
  `let input = '';
for await (const chunk of process.stdin) input += chunk;
if (process.argv[2] === 'crash') process.exit(3);
if (process.argv[2] === 'chat') console.log('I cannot do that.');
else if (input.includes('Make it blue.') && input.includes('old'))
  console.log('Here you go:\\n\`\`\`html\\n<!doctype html>\\n<html><body>new</body></html>\\n\`\`\`');
`,
);

async function watchOnce(mode) {
  handoffRequests.length = 0;
  queuedHandoffs = [
    {
      id: 'handoff-unit',
      artifactId: 'artifact-unit',
      threadIds: ['thread-unit'],
      status: 'queued',
      artifact: { id: 'artifact-unit', slug: 'unit', title: 'Unit' },
    },
  ];
  const originalError = console.error;
  console.error = () => undefined;

  try {
    await captureLogs(() =>
      runDocscnCli([
        'handoff',
        'watch',
        '--once',
        '--exec',
        `node "${fakeAgentPath}" ${mode}`,
        '--host',
        `http://127.0.0.1:${handoffServer.address().port}`,
        '--api-key',
        'docscn_sk_unit',
      ]),
    );
  } finally {
    console.error = originalError;
  }

  return handoffRequests.at(-1);
}

try {
  const revised = await watchOnce('ok');
  assert.equal(revised.url, '/api/artifacts/artifact-unit/revisions');
  assert.equal(revised.body.handoffId, 'handoff-unit');
  assert.equal(
    revised.body.html,
    '<!doctype html>\n<html><body>new</body></html>',
  );
  assert.equal(revised.body.resolvedThreadIds, undefined);

  const crashed = await watchOnce('crash');
  assert.equal(crashed.method, 'PATCH');
  assert.equal(crashed.body.status, 'failed');
  assert.match(crashed.body.message, /exited with code 3/);

  const chatted = await watchOnce('chat');
  assert.match(chatted.body.message, /complete HTML document/);
} finally {
  await new Promise((resolve) => handoffServer.close(resolve));
}

await assertRejectsWith(
  () => runDocscnCli(['handoff', 'watch']),
  /--exec <command>/,
);

// A folder publishes as a docs site
const docsFolder = join(configDir, 'docs');
await mkdir(join(docsFolder, 'guide'), { recursive: true });
await mkdir(join(docsFolder, 'node_modules'), { recursive: true });
await writeFile(join(docsFolder, 'index.md'), '# Home');
await writeFile(join(docsFolder, 'copy.md'), '# Home');
await writeFile(join(docsFolder, 'guide', 'setup.md'), '# Setup');
await writeFile(join(docsFolder, 'build.sh'), 'exit 0');
await writeFile(join(docsFolder, '.env'), 'SECRET=1');
await writeFile(join(docsFolder, 'node_modules', 'readme.md'), '# Package');
await symlink(htmlPath, join(docsFolder, 'linked.md'));

const siteRequests = [];
const uploadedBlobs = new Map();
let takesBatches = true;
const siteServer = createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) {
    chunks.push(chunk);
  }
  const body = Buffer.concat(chunks);
  siteRequests.push(`${request.method} ${request.url}`);
  assert.equal(request.headers.authorization, 'Bearer docscn_sk_unit');
  response.setHeader('content-type', 'application/json');

  if (request.method === 'PUT') {
    uploadedBlobs.set(request.url.split('/').at(-1), body.toString());
    response.statusCode = 201;
    response.end('{}');
    return;
  }

  if (request.url === '/api/site-blobs') {
    if (takesBatches) {
      const form = await new Response(body, {
        headers: { 'content-type': request.headers['content-type'] },
      }).formData();

      for (const file of form.getAll('files')) {
        const content = await file.text();
        uploadedBlobs.set(
          createHash('sha256').update(content).digest('hex'),
          content,
        );
      }
    }

    response.statusCode = takesBatches ? 201 : 404;
    response.end('{}');
    return;
  }

  const payload = JSON.parse(body.toString());
  assert.deepEqual(
    payload.files.map((file) => file.path),
    ['copy.md', 'guide/setup.md', 'index.md'],
  );
  const missing = [...new Set(payload.files.map((file) => file.sha256))].filter(
    (hash) => !uploadedBlobs.has(hash),
  );

  response.statusCode = missing.length ? 409 : 201;
  response.end(
    JSON.stringify(
      missing.length
        ? { error: 'missing files', missing }
        : {
            result: {
              title: 'Home',
              url: '/sites/home-12345678',
              pageCount: 3,
              revisionVersion: 1,
              warnings: ['index.md: broken link'],
            },
          },
    ),
  );
});
await new Promise((resolve) => siteServer.listen(0, '127.0.0.1', resolve));
const siteHost = `http://127.0.0.1:${siteServer.address().port}`;
const siteArgs = ['--host', siteHost, '--api-key', 'docscn_sk_unit'];

try {
  const publishLogs = (
    await captureLogs(() => runDocscnCli(['publish', docsFolder, ...siteArgs]))
  ).join('\n');
  assert.match(publishLogs, /Published "Home" \(3 pages, version 1\)/);
  assert.match(
    publishLogs,
    /Skipped 2 unsupported files: build\.sh, linked\.md/,
  );
  assert.ok(publishLogs.includes(`${siteHost}/sites/home-12345678`));
  assert.deepEqual([...uploadedBlobs.values()].sort(), ['# Home', '# Setup']);
  assert.deepEqual(siteRequests, [
    'POST /api/sites',
    'POST /api/site-blobs',
    'POST /api/sites',
  ]);

  // Older servers only take one file per request.
  takesBatches = false;
  uploadedBlobs.clear();
  await captureLogs(() => runDocscnCli(['publish', docsFolder, ...siteArgs]));
  assert.deepEqual([...uploadedBlobs.values()].sort(), ['# Home', '# Setup']);

  siteRequests.length = 0;
  await captureLogs(() =>
    runDocscnCli(['revise', 'home-12345678', docsFolder, ...siteArgs]),
  );
  assert.deepEqual(siteRequests, ['POST /api/sites/home-12345678/revisions']);

  await assertRejectsWith(
    () =>
      runDocscnCli([
        'publish',
        join(docsFolder, 'node_modules', '..', 'guide'),
        '--visibility',
        'secret',
        ...siteArgs,
      ]),
    /Invalid visibility/,
  );
} finally {
  await new Promise((resolve) => siteServer.close(resolve));
}

// Options are checked before anything is published
const { normalizeArgs } = await import('../dist/packages/cli/src/lib/args.js');

assert.deepEqual(
  normalizeArgs(['a.html', '--visibility=private', '--title=a=b', '--json']),
  ['a.html', '--visibility', 'private', '--title', 'a=b', '--json'],
);
assert.deepEqual(normalizeArgs(['--body', '- a list', '--anchor-x', '-5']), [
  '--body',
  '- a list',
  '--anchor-x',
  '-5',
]);
for (const [args, message] of [
  [['--visiblity', 'private'], /Unknown option "--visiblity"/],
  [['--visiblity=private'], /Unknown option "--visiblity"/],
  [['--visibility'], /Missing value for --visibility/],
  [['--title', '--visibility', 'private'], /Missing value for --title/],
  [['--json=true'], /--json does not take a value/],
]) {
  assert.throws(() => normalizeArgs(args), message);
}

const publishedVisibilities = [];
const visibilityServer = createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) {
    chunks.push(chunk);
  }
  publishedVisibilities.push(
    JSON.parse(Buffer.concat(chunks).toString('utf8')).visibility,
  );
  response.setHeader('content-type', 'application/json');
  response.end(
    JSON.stringify({
      result: { artifactId: 'a', slug: 'a', url: '/artifacts/a' },
    }),
  );
});
await new Promise((resolve) =>
  visibilityServer.listen(0, '127.0.0.1', resolve),
);
const visibilityHost = `http://127.0.0.1:${visibilityServer.address().port}`;
const visibilityArgs = [
  'publish',
  goodHtmlPath,
  `--host=${visibilityHost}`,
  '--api-key=docscn_sk_unit',
];

try {
  await captureLogs(() =>
    runDocscnCli([...visibilityArgs, '--visibility=private']),
  );
  await assertRejectsWith(
    () => runDocscnCli([...visibilityArgs, '--visiblity', 'private']),
    /Unknown option/,
  );
  assert.deepEqual(publishedVisibilities, ['private']);
} finally {
  await new Promise((resolve) => visibilityServer.close(resolve));
}

// A config file that cannot be parsed is never overwritten
const brokenConfig =
  '{ "profiles": { "default": { "apiKey": "docscn_sk_x" } },';
await writeFile(getConfigPath(), brokenConfig);

for (const callback of [
  () => runDocscnCli(['publish', goodHtmlPath, '--host', visibilityHost]),
  () => saveDefaultProfile({ apiKey: 'docscn_sk_new', host: visibilityHost }),
  () => saveAnonymousClaimReceipt(visibilityHost, { artifactId: 'a' }),
]) {
  await assert.rejects(callback, (error) => {
    assert.match(error.message, /is not valid JSON/);
    assert.doesNotMatch(error.message, /docscn_sk/);
    return true;
  });
}
assert.equal(await readFile(getConfigPath(), 'utf8'), brokenConfig);
// The coverage run loads the MCP tests in this process with the same config
await rm(getConfigPath());

console.log('cli unit ok');

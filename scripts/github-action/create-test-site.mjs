/**
 * Publishes a one-page docs site on a local server, for the CI steps that
 * update it with action.yml. Saves the address and API key as step outputs.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { appendFile } from 'node:fs/promises';
import { createTestApiKey } from '../lib/test-account.mjs';

const base = process.env.DOCSCN_TEST_URL ?? 'http://localhost:3000';
const apiKey = await createTestApiKey(base, 'GitHub Action');
const headers = {
  authorization: `Bearer ${apiKey}`,
  'content-type': 'application/json',
};
const content = '# Before the action ran\n';
const sha256 = createHash('sha256').update(content).digest('hex');
const upload = await fetch(`${base}/api/site-blobs/${sha256}`, {
  method: 'PUT',
  headers: { ...headers, 'content-type': 'application/octet-stream' },
  body: content,
});

assert.ok(upload.ok, `upload failed with ${upload.status}`);

const publish = await fetch(`${base}/api/sites`, {
  method: 'POST',
  headers,
  body: JSON.stringify({ files: [{ path: 'index.md', sha256 }] }),
});

assert.equal(publish.status, 201);

const { result } = await publish.json();

await appendFile(
  process.env.GITHUB_OUTPUT,
  `site=${new URL(result.url, base)}\napi-key=${apiKey}\n`,
);

import assert from 'node:assert/strict';

const { getArtifactById, getArtifacts, getReviewThreads, mockArtifacts } =
  await import('../dist/packages/db/src/lib/db.js');

const incidentArtifact = mockArtifacts.find(
  (artifact) => artifact.id === 'artifact-incident-timeline',
);
assert.ok(incidentArtifact);

assert.equal(
  getArtifactById('artifact-incident-timeline')?.id,
  'artifact-incident-timeline',
);
assert.equal(
  getArtifactById('checkout-latency-incident-timeline')?.slug,
  'checkout-latency-incident-timeline',
);
assert.equal(getArtifactById('missing-artifact'), undefined);
assert.ok(getArtifacts().length >= 4);

const incidentThreads = getReviewThreads('artifact-incident-timeline');
assert.equal(incidentThreads.length, 1);
assert.equal(incidentThreads[0].id, 'thread-impact');

console.log('db unit ok');

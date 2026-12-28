import { NextResponse } from 'next/server';
import {
  canMutateArtifact,
  createArtifactRevision,
  findAgentHandoff,
  HandoffClosedError,
  HtmlStorageFullError,
  findArtifactOutline,
} from '@docscn/db';
import type { SubmitRevisionInput } from '@docscn/sdk';
import {
  artifactHtmlMaxBytes,
  findTooLongText,
  getHtmlStorageLimitBytes,
  getUtf8ByteLength,
  nameMaxLength,
  summaryMaxLength,
} from '../../../../../lib/artifact-limits';
import { listHandoffResolvedThreadIds } from '../../../../../lib/handoffs';
import { notifyAboutRevision } from '../../../../../lib/notify';
import { isIntegrationSource, isString } from '../../../../../lib/payload';
import {
  getRequestPrincipal,
  hasBearerToken,
} from '../../../../../lib/publisher';
import { htmlJsonMaxBytes, readJson } from '../../../../../lib/request-body';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ artifactId: string }> },
) {
  const { artifactId } = await params;
  const principal = await getRequestPrincipal(request);

  if (!principal) {
    return NextResponse.json(
      {
        error: hasBearerToken(request)
          ? 'Invalid API key.'
          : 'Sign in to revise artifacts.',
      },
      { status: 401 },
    );
  }

  const artifact = await findArtifactOutline(artifactId, {
    includeUnlisted: true,
    viewerUserId: principal.userId,
    viewerEmail: principal.verifiedEmail,
  });

  if (!artifact) {
    return NextResponse.json({ error: 'Artifact not found.' }, { status: 404 });
  }

  if (!canMutateArtifact(artifact, principal.userId)) {
    return NextResponse.json(
      { error: 'Only the artifact owner can submit revisions.' },
      { status: 403 },
    );
  }

  if (artifact.metadata.kind === 'docs-site') {
    return NextResponse.json(
      { error: 'Docs sites are revised through /api/sites.' },
      { status: 400 },
    );
  }

  const body = await readJson(request, htmlJsonMaxBytes);

  if (
    !body ||
    !isString(body.html) ||
    !isString(body.summary) ||
    !isString(body.authorName) ||
    !body.html.toLowerCase().includes('<html')
  ) {
    return NextResponse.json(
      { error: 'Invalid artifact revision payload.' },
      { status: 400 },
    );
  }

  const tooLong = findTooLongText([
    ['Summary', body.summary, summaryMaxLength],
    ['Author name', body.authorName, nameMaxLength],
  ]);

  if (tooLong) {
    return NextResponse.json({ error: tooLong }, { status: 400 });
  }

  if (getUtf8ByteLength(body.html) > artifactHtmlMaxBytes) {
    return NextResponse.json(
      { error: 'HTML must be 1 MB or smaller.' },
      { status: 413 },
    );
  }

  const handoff = isString(body.handoffId)
    ? await findAgentHandoff(body.handoffId)
    : undefined;

  if (
    body.handoffId !== undefined &&
    (!handoff || handoff.artifactId !== artifact.id)
  ) {
    return NextResponse.json({ error: 'Handoff not found.' }, { status: 404 });
  }

  const resolvedThreadIds = Array.isArray(body.resolvedThreadIds)
    ? body.resolvedThreadIds.filter(isString)
    : handoff
      ? await listHandoffResolvedThreadIds(handoff)
      : [];

  const input: SubmitRevisionInput = {
    artifactId: artifact.id,
    html: body.html,
    summary: body.summary,
    authorName:
      principal.kind === 'session'
        ? principal.name || body.authorName
        : body.authorName,
    actorUserId: principal.userId,
    source: isIntegrationSource(body.source)
      ? body.source
      : principal.kind === 'session'
        ? 'web'
        : 'automation',
    resolvedThreadIds,
    handoffId: handoff?.id,
  };

  let revision;

  try {
    revision = await createArtifactRevision(input, {
      htmlStorageLimitBytes: getHtmlStorageLimitBytes(),
    });
  } catch (error) {
    if (error instanceof HandoffClosedError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }

    if (error instanceof HtmlStorageFullError) {
      return NextResponse.json({ error: error.message }, { status: 507 });
    }

    throw error;
  }

  if (revision) {
    await notifyAboutRevision({
      artifact,
      resolvedThreadIds,
      isHandoff: Boolean(handoff),
      summary: revision.summary,
      actor: revision.author,
      principal,
    });
  }

  return NextResponse.json({ revision }, { status: 201 });
}

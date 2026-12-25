import { NextResponse } from 'next/server';
import {
  canMutateArtifact,
  createAgentHandoff,
  findArtifactOutline,
  listArtifactHandoffs,
} from '@docscn/db';
import {
  getRequestPrincipal,
  hasBearerToken,
} from '../../../../../lib/publisher';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ artifactId: string }> },
) {
  const { artifactId } = await params;
  const principal = await getRequestPrincipal(request);

  if (!principal && hasBearerToken(request)) {
    return NextResponse.json({ error: 'Invalid API key.' }, { status: 401 });
  }

  const artifact = await findArtifactOutline(artifactId, {
    includeUnlisted: true,
    viewerUserId: principal?.userId,
    viewerEmail: principal?.verifiedEmail,
  });

  if (!artifact) {
    return NextResponse.json({ error: 'Artifact not found.' }, { status: 404 });
  }

  return NextResponse.json({
    handoffs: await listArtifactHandoffs(artifact.id),
  });
}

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
          : 'Sign in to send comments to an agent.',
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
      { error: 'Only the artifact owner can send comments to an agent.' },
      { status: 403 },
    );
  }

  if (artifact.metadata.kind === 'docs-site') {
    return NextResponse.json(
      { error: 'Comments on docs sites cannot be sent to an agent.' },
      { status: 400 },
    );
  }

  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  const threadIds = body?.threadIds;

  if (
    threadIds !== undefined &&
    !(
      Array.isArray(threadIds) &&
      threadIds.every((id): id is string => typeof id === 'string')
    )
  ) {
    return NextResponse.json(
      { error: 'threadIds must be a list of review thread ids.' },
      { status: 400 },
    );
  }

  const handoff = await createAgentHandoff({
    artifactId: artifact.id,
    requestedByUserId: principal.userId,
    threadIds,
  });

  if (!handoff) {
    return NextResponse.json(
      { error: 'These comments are resolved or already with an agent.' },
      { status: 409 },
    );
  }

  return NextResponse.json({ handoff }, { status: 201 });
}

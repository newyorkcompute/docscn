import { NextResponse } from 'next/server';
import { findArtifactOutline, getArtifactRevision } from '@docscn/db';
import {
  getRequestPrincipal,
  hasBearerToken,
} from '../../../../../../lib/publisher';
import { loadHtmlOrReject } from '../../../../../../lib/revision-html';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ artifactId: string; revisionId: string }> },
) {
  const { artifactId, revisionId } = await params;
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

  const revision = await loadHtmlOrReject(
    getArtifactRevision(artifact.id, revisionId),
  );

  if (revision instanceof Response) {
    return revision;
  }

  if (!revision) {
    return NextResponse.json({ error: 'Revision not found.' }, { status: 404 });
  }

  return NextResponse.json({ revision });
}

import { NextResponse } from 'next/server';
import {
  canMutateArtifact,
  deleteArtifact,
  findArtifact,
  findArtifactOutline,
  getArtifactRevision,
  listReviewThreads,
  updateArtifact,
} from '@docscn/db';
import { visibilityOptions, type ArtifactVisibility } from '@docscn/sdk';
import { artifactTitleMaxLength } from '../../../../lib/artifact-limits';
import { getRequestPrincipal, hasBearerToken } from '../../../../lib/publisher';
import { loadHtmlOrReject } from '../../../../lib/revision-html';
import { readJson } from '../../../../lib/request-body';

/** Older revisions come without HTML, which grows with every revision. */
async function findArtifactWithCurrentHtml(
  ...args: Parameters<typeof findArtifactOutline>
) {
  const found = await findArtifactOutline(...args);

  if (!found) {
    return undefined;
  }

  const current = await getArtifactRevision(found.id, found.currentRevisionId);

  return {
    ...found,
    revisions: found.revisions.map((revision) =>
      revision.id === current?.id ? current : revision,
    ),
  };
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ artifactId: string }> },
) {
  const { artifactId } = await params;
  const principal = await getRequestPrincipal(request);

  if (!principal && hasBearerToken(request)) {
    return NextResponse.json({ error: 'Invalid API key.' }, { status: 401 });
  }

  const onlyCurrentHtml =
    new URL(request.url).searchParams.get('html') === 'current';
  const loadArtifact = onlyCurrentHtml
    ? findArtifactWithCurrentHtml
    : findArtifact;
  const artifact = await loadHtmlOrReject(
    loadArtifact(artifactId, {
      includeUnlisted: true,
      viewerUserId: principal?.userId,
      viewerEmail: principal?.verifiedEmail,
    }),
  );

  if (artifact instanceof Response) {
    return artifact;
  }

  if (!artifact) {
    return NextResponse.json({ error: 'Artifact not found.' }, { status: 404 });
  }

  return NextResponse.json({
    artifact,
    threads: await listReviewThreads(artifact.id),
  });
}

async function getOwnedArtifact(request: Request, artifactId: string) {
  const principal = await getRequestPrincipal(request);

  if (!principal) {
    return {
      response: NextResponse.json(
        {
          error: hasBearerToken(request)
            ? 'Invalid API key.'
            : 'Sign in to manage this artifact.',
        },
        { status: 401 },
      ),
    };
  }

  const artifact = await findArtifactOutline(artifactId, {
    includeUnlisted: true,
    viewerUserId: principal.userId,
    viewerEmail: principal.verifiedEmail,
  });

  if (!artifact) {
    return {
      response: NextResponse.json(
        { error: 'Artifact not found.' },
        { status: 404 },
      ),
    };
  }

  if (!canMutateArtifact(artifact, principal.userId)) {
    return {
      response: NextResponse.json(
        { error: 'Only the artifact owner can change or delete it.' },
        { status: 403 },
      ),
    };
  }

  return { artifact };
}

function parseArtifactUpdate(body: Record<string, unknown> | null) {
  const { title, visibility } = body ?? {};

  if (title === undefined && visibility === undefined) {
    return { error: 'Send a title or visibility to update.' };
  }

  if (
    visibility !== undefined &&
    !visibilityOptions.includes(visibility as ArtifactVisibility)
  ) {
    return { error: 'Invalid artifact visibility.' };
  }

  const trimmedTitle = typeof title === 'string' ? title.trim() : '';

  if (
    title !== undefined &&
    (!trimmedTitle || trimmedTitle.length > artifactTitleMaxLength)
  ) {
    return {
      error: `Enter a title of 1 to ${artifactTitleMaxLength} characters.`,
    };
  }

  return {
    update: {
      title: title === undefined ? undefined : trimmedTitle,
      visibility: visibility as ArtifactVisibility | undefined,
    },
  };
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ artifactId: string }> },
) {
  const { artifactId } = await params;
  const result = await getOwnedArtifact(request, artifactId);

  if ('response' in result) {
    return result.response;
  }

  const parsed = parseArtifactUpdate(await readJson(request));

  if ('error' in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const updated = await updateArtifact({
    artifactId: result.artifact.id,
    ...parsed.update,
  });

  return NextResponse.json({ artifact: updated });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ artifactId: string }> },
) {
  const { artifactId } = await params;
  const result = await getOwnedArtifact(request, artifactId);

  if ('response' in result) {
    return result.response;
  }

  await deleteArtifact(result.artifact.id);

  return NextResponse.json({ ok: true });
}

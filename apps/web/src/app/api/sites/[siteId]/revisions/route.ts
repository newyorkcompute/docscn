import { canMutateArtifact, reviseSite } from '@docscn/db';
import { getArtifactPath, type PublishSiteResult } from '@docscn/sdk';
import { isIntegrationSource, isString } from '../../../../../lib/payload';
import {
  getRequestPrincipal,
  hasBearerToken,
} from '../../../../../lib/publisher';
import {
  prepareSite,
  rejectSitePublisher,
} from '../../../../../lib/site-publishing';
import { findSite } from '../../../../../lib/sites';
import { siteJsonMaxBytes, readJson } from '../../../../../lib/request-body';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ siteId: string }> },
) {
  const { siteId } = await params;
  const principal = await getRequestPrincipal(request);
  const rejection = rejectSitePublisher(principal, hasBearerToken(request));

  if (rejection || !principal) {
    return rejection;
  }

  const artifact = await findSite(siteId, principal);

  if (!artifact) {
    return Response.json({ error: 'Docs site not found.' }, { status: 404 });
  }

  if (!canMutateArtifact(artifact, principal.userId)) {
    return Response.json(
      { error: 'Only the owner can update this docs site.' },
      { status: 403 },
    );
  }

  const body = await readJson(request, siteJsonMaxBytes);

  if (!body || !isString(body.summary)) {
    return Response.json(
      { error: 'Invalid docs site revision payload.' },
      { status: 400 },
    );
  }

  const site = await prepareSite(principal.userId, body.files);

  if (site instanceof Response) {
    return site;
  }

  const revision = await reviseSite({
    ...site,
    artifactId: artifact.id,
    summary: body.summary,
    authorName:
      (principal.kind === 'session' && principal.name) ||
      (isString(body.authorName) ? body.authorName : 'docscn'),
    source: isIntegrationSource(body.source) ? body.source : 'automation',
  });

  return Response.json(
    {
      result: {
        artifactId: artifact.id,
        slug: artifact.slug,
        url: getArtifactPath(artifact),
        revisionId: revision.id,
        revisionVersion: revision.version,
        title: artifact.metadata.title,
        pageCount: site.pages.length,
        warnings: site.warnings,
      } satisfies PublishSiteResult,
    },
    { status: 201 },
  );
}

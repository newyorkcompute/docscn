import { publishSite } from '@docscn/db';
import {
  getArtifactPath,
  visibilityOptions,
  type ArtifactVisibility,
  type PublishSiteResult,
} from '@docscn/sdk';
import { isIntegrationSource, isString } from '../../../lib/payload';
import { getRequestPrincipal, hasBearerToken } from '../../../lib/publisher';
import { prepareSite, rejectSitePublisher } from '../../../lib/site-publishing';
import { siteJsonMaxBytes, readJson } from '../../../lib/request-body';

export async function POST(request: Request) {
  const principal = await getRequestPrincipal(request);
  const rejection = rejectSitePublisher(principal, hasBearerToken(request));

  if (rejection || !principal) {
    return rejection;
  }

  const body = await readJson(request, siteJsonMaxBytes);
  const visibility = (body?.visibility ?? 'unlisted') as ArtifactVisibility;

  if (!body || !visibilityOptions.includes(visibility)) {
    return Response.json(
      { error: 'Invalid docs site publish payload.' },
      { status: 400 },
    );
  }

  const site = await prepareSite(principal.userId, body.files);

  if (site instanceof Response) {
    return site;
  }

  const homePage = site.pages.find((page) => page.route === '');
  const title = isString(body.title)
    ? body.title.trim()
    : (homePage?.title ?? 'Documentation');
  const { artifact, revision } = await publishSite({
    ...site,
    title,
    description: isString(body.description)
      ? body.description
      : (homePage?.description ?? ''),
    visibility,
    authorName:
      (principal.kind === 'session' && principal.name) ||
      (isString(body.authorName) ? body.authorName : 'docscn'),
    ownerUserId: principal.userId,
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
        title,
        pageCount: site.pages.length,
        warnings: site.warnings,
      } satisfies PublishSiteResult,
    },
    { status: 201 },
  );
}

import { isSiteFileUnchanged, readSiteFile } from '@docscn/db';
import { getSiteContentType } from '@docscn/sites';
import { getRequestPrincipal } from '../../../../lib/publisher';
import { findSite } from '../../../../lib/sites';

/** The sha256 in an `If-None-Match` header, which proxies may mark as weak. */
function getCachedSha256(request: Request) {
  return request.headers
    .get('if-none-match')
    ?.match(/^(?:W\/)?"([0-9a-f]{64})"$/)?.[1];
}

function getHeaders(filePath: string, sha256: string) {
  const contentType =
    getSiteContentType(filePath) ?? 'application/octet-stream';

  return {
    // Access can be revoked at any time, so browsers must always ask again.
    'cache-control': 'private, no-cache',
    'content-type': contentType,
    // Keeps scripts inside a published SVG from running on this origin.
    ...(contentType === 'image/svg+xml' && {
      'content-security-policy':
        "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox",
    }),
    etag: `"${sha256}"`,
    'x-content-type-options': 'nosniff',
  };
}

/** Images, PDFs, and downloads that belong to a docs site. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ site: string; path: string[] }> },
) {
  const { site: siteSlug, path } = await params;
  const principal = await getRequestPrincipal(request);
  const site = await findSite(siteSlug, principal ?? {});

  if (!site) {
    return new Response('Not found', { status: 404 });
  }

  const filePath = path.join('/');
  const cachedSha256 = getCachedSha256(request);

  if (
    cachedSha256 &&
    (await isSiteFileUnchanged(site.currentRevisionId, filePath, cachedSha256))
  ) {
    return new Response(null, {
      status: 304,
      headers: getHeaders(filePath, cachedSha256),
    });
  }

  const file = await readSiteFile(site.currentRevisionId, filePath);

  return file
    ? new Response(file.bytes as Uint8Array<ArrayBuffer>, {
        headers: getHeaders(filePath, file.sha256),
      })
    : new Response('Not found', { status: 404 });
}

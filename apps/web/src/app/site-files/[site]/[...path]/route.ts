import { readSiteFile } from '@docscn/db';
import { getSiteContentType } from '@docscn/sites';
import { getRequestPrincipal } from '../../../../lib/publisher';
import { findSite } from '../../../../lib/sites';

/** Images, PDFs, and downloads that belong to a docs site. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ site: string; path: string[] }> },
) {
  const { site: siteSlug, path } = await params;
  const principal = await getRequestPrincipal(request);
  const site = await findSite(siteSlug, principal ?? {});
  const filePath = path.join('/');
  const file = site && (await readSiteFile(site.currentRevisionId, filePath));

  if (!file) {
    return new Response('Not found', { status: 404 });
  }

  const etag = `"${file.sha256}"`;
  const contentType =
    getSiteContentType(filePath) ?? 'application/octet-stream';
  const headers = {
    // Access can be revoked at any time, so browsers must always ask again.
    'cache-control': 'private, no-cache',
    'content-type': contentType,
    // Keeps scripts inside a published SVG from running on this origin.
    ...(contentType === 'image/svg+xml' && {
      'content-security-policy':
        "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox",
    }),
    etag,
    'x-content-type-options': 'nosniff',
  };

  return request.headers.get('if-none-match') === etag
    ? new Response(null, { status: 304, headers })
    : new Response(file.bytes as Uint8Array<ArrayBuffer>, { headers });
}

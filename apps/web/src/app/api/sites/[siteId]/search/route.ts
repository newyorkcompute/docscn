import { getRequestPrincipal } from '../../../../../lib/publisher';
import { findSite, getSiteSearch } from '../../../../../lib/sites';

const maxQueryLength = 200;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ siteId: string }> },
) {
  const { siteId } = await params;
  const principal = await getRequestPrincipal(request);
  const site = await findSite(siteId, principal ?? {});

  if (!site) {
    return Response.json({ error: 'Docs site not found.' }, { status: 404 });
  }

  const query = new URL(request.url).searchParams.get('q') ?? '';
  const search = await getSiteSearch(site.currentRevisionId);

  return Response.json({ results: search(query.slice(0, maxQueryLength)) });
}

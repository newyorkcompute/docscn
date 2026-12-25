import {
  findArtifactOutline,
  isDatabaseConfigured,
  listSiteSearchPages,
} from '@docscn/db';
import type { ArtifactOutline } from '@docscn/sdk';
import { createSiteSearch, type SiteSearch } from '@docscn/sites';

interface SiteViewer {
  userId?: string;
  verifiedEmail?: string;
}

export async function findSite(
  idOrSlug: string,
  viewer: SiteViewer,
): Promise<ArtifactOutline | undefined> {
  if (!isDatabaseConfigured()) {
    return undefined;
  }

  const artifact = await findArtifactOutline(idOrSlug, {
    includeUnlisted: true,
    viewerUserId: viewer.userId,
    viewerEmail: viewer.verifiedEmail,
  });

  return artifact?.metadata.kind === 'docs-site' ? artifact : undefined;
}

const maxCachedSearches = 20;
/** Revisions never change, so an index stays valid for its revision. */
const searches = new Map<string, SiteSearch>();

export async function getSiteSearch(revisionId: string): Promise<SiteSearch> {
  const search =
    searches.get(revisionId) ??
    createSiteSearch(await listSiteSearchPages(revisionId));

  // Re-inserting keeps the most recently used indexes at the end.
  searches.delete(revisionId);
  searches.set(revisionId, search);

  if (searches.size > maxCachedSearches) {
    searches.delete(searches.keys().next().value as string);
  }

  return search;
}

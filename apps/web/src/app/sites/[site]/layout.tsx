import '../sites.css';
import type { ReactNode } from 'react';
import { canMutateArtifact, listArtifactShares } from '@docscn/db';
import { buildSiteNavigation } from '@docscn/sites';
import { SiteFrame } from '../../../components/site-frame';
import { loadSite } from '../../../lib/site-loader';

/**
 * Browsers keep a layout while people move between its pages, so the navigation
 * of a large site is sent once. Each page checks access again on its own.
 */
export default async function SiteLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ site: string }>;
}) {
  const { session, site, pages } = await loadSite((await params).site);

  // The page explains why there is nothing to see.
  if (!site) {
    return children;
  }

  const isOwner = canMutateArtifact(site, session?.user.id);

  return (
    <SiteFrame
      isOwner={isOwner}
      navigation={buildSiteNavigation(pages)}
      shares={isOwner ? await listArtifactShares(site.id) : []}
      site={{
        id: site.id,
        slug: site.slug,
        title: site.metadata.title,
        visibility: site.metadata.visibility,
        ownerLabel: site.metadata.author.name,
      }}
    >
      {children}
    </SiteFrame>
  );
}

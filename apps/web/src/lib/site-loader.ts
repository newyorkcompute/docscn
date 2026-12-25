import { cache } from 'react';
import { listSitePages } from '@docscn/db';
import { getVerifiedEmail } from './email-verification';
import { getServerSession } from './session';
import { findSite } from './sites';

/** The layout and the page both need the site, so one request loads it once. */
export const loadSite = cache(async (siteSlug: string) => {
  const session = await getServerSession();
  const site = await findSite(siteSlug, {
    userId: session?.user.id,
    verifiedEmail: getVerifiedEmail(session?.user),
  });

  return {
    session,
    site,
    pages: site ? await listSitePages(site.currentRevisionId) : [],
  };
});

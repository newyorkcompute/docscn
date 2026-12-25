import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { listSiteFilePaths, readSiteFile } from '@docscn/db';
import {
  buildSiteNavigation,
  createSiteLinkIndex,
  flattenSiteNavigation,
  getSitePageHref,
  renderSitePage,
} from '@docscn/sites';
import { EmailVerificationNotice } from '../../../../components/email-verification-notice';
import { SitePageContent } from '../../../../components/site-page-content';
import { getVerifiedEmail } from '../../../../lib/email-verification';
import { loadSite } from '../../../../lib/site-loader';

export const dynamic = 'force-dynamic';

interface SitePageProps {
  params: Promise<{ site: string; page?: string[] }>;
}

function decodeSegment(segment: string) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

async function loadPage(siteSlug: string, route: string) {
  const loaded = await loadSite(siteSlug);

  return {
    ...loaded,
    page: loaded.pages.find((candidate) => candidate.route === route),
  };
}

async function resolveParams(params: SitePageProps['params']) {
  const { site, page = [] } = await params;

  return { siteSlug: site, route: page.map(decodeSegment).join('/') };
}

export async function generateMetadata({
  params,
}: SitePageProps): Promise<Metadata> {
  const { siteSlug, route } = await resolveParams(params);
  const { site, page } = await loadPage(siteSlug, route);

  if (!site) {
    return { title: 'Docs not found', robots: { index: false } };
  }

  const title =
    page && page.title !== site.metadata.title
      ? `${page.title} | ${site.metadata.title}`
      : site.metadata.title;
  const description =
    page?.description ?? (site.metadata.description || undefined);

  return {
    title: { absolute: title },
    description,
    openGraph: { title, description },
    twitter: { title, description },
    robots: { index: site.metadata.visibility === 'public' },
  };
}

export default async function SitePage({ params }: SitePageProps) {
  const { siteSlug, route } = await resolveParams(params);
  const { session, site, pages, page } = await loadPage(siteSlug, route);

  if (!site) {
    if (!session || getVerifiedEmail(session.user)) {
      notFound();
    }

    return (
      <main className="app-page">
        <EmailVerificationNotice user={session.user} />
        <p className="mx-auto max-w-xl px-4 py-16 text-center text-muted-foreground">
          These docs do not exist, or they are private and shared with an email
          address you have not verified yet.
        </p>
      </main>
    );
  }

  const readingOrder = flattenSiteNavigation(buildSiteNavigation(pages));

  if (!page) {
    // Links copied from a repository often end in the file name.
    const target =
      pages.find((candidate) => candidate.path === route) ??
      (route === '' ? readingOrder[0] : undefined);

    if (!target) {
      notFound();
    }

    redirect(getSitePageHref(site.slug, target.route));
  }

  const [file, filePaths] = await Promise.all([
    readSiteFile(site.currentRevisionId, page.path),
    listSiteFilePaths(site.currentRevisionId),
  ]);

  if (!file) {
    notFound();
  }

  const rendered = renderSitePage({
    siteSlug: site.slug,
    path: page.path,
    source: new TextDecoder().decode(file.bytes),
    index: createSiteLinkIndex(pages, filePaths),
  });
  const position = readingOrder.findIndex((item) => item.route === route);

  return (
    <SitePageContent
      next={readingOrder[position + 1]}
      page={{ ...rendered, title: page.title }}
      previous={readingOrder[position - 1]}
      siteSlug={site.slug}
    />
  );
}

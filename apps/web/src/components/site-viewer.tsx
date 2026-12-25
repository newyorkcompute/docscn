'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Menu, Share2, X } from 'lucide-react';
import type { ArtifactShare, ArtifactVisibility } from '@docscn/sdk';
import {
  getSitePageHref,
  type RenderedSitePage,
  type SiteNavItem,
} from '@docscn/sites';
import { Button, cn } from '@docscn/ui';
import { ShareDialog } from './share-dialog';
import { SiteSearch } from './site-search';
import { ThemeToggle } from './theme-toggle';

interface PageLink {
  title: string;
  route: string;
}

function SiteNav({
  currentRoute,
  items,
  onNavigate,
  siteSlug,
}: {
  currentRoute: string;
  items: SiteNavItem[];
  onNavigate: () => void;
  siteSlug: string;
}) {
  return (
    <ul className="site-nav">
      {items.map((item) => (
        <li key={item.route ?? `folder-${item.title}`}>
          {item.route === undefined ? (
            <span className="site-nav-folder">{item.title}</span>
          ) : (
            <Link
              aria-current={item.route === currentRoute ? 'page' : undefined}
              className={cn(
                'site-nav-link',
                item.children.length > 0 && 'font-medium',
              )}
              href={getSitePageHref(siteSlug, item.route)}
              onClick={onNavigate}
              prefetch={false}
            >
              {item.title}
            </Link>
          )}
          {item.children.length ? (
            <SiteNav
              currentRoute={currentRoute}
              items={item.children}
              onNavigate={onNavigate}
              siteSlug={siteSlug}
            />
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function SiteViewer({
  isOwner,
  navigation,
  next,
  page,
  previous,
  shares,
  site,
}: {
  isOwner: boolean;
  navigation: SiteNavItem[];
  next?: PageLink;
  page: RenderedSitePage & PageLink;
  previous?: PageLink;
  shares: ArtifactShare[];
  site: {
    id: string;
    slug: string;
    title: string;
    visibility: ArtifactVisibility;
    ownerLabel: string;
  };
}) {
  const router = useRouter();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);

  useEffect(() => setIsMenuOpen(false), [page.route]);

  return (
    <div className="min-h-svh">
      <header className="app-header sticky top-0 z-40">
        <div className="mx-auto flex h-14 max-w-[88rem] items-center gap-3 px-4 sm:px-6">
          <Button
            aria-controls="site-navigation"
            aria-expanded={isMenuOpen}
            aria-label={isMenuOpen ? 'Close navigation' : 'Open navigation'}
            className="h-8 w-8 px-0 lg:hidden"
            onClick={() => setIsMenuOpen((open) => !open)}
            size="sm"
            variant="outline"
          >
            {isMenuOpen ? (
              <X className="h-4 w-4" />
            ) : (
              <Menu className="h-4 w-4" />
            )}
          </Button>
          <Link
            className="min-w-0 flex-1 truncate font-display text-lg font-semibold tracking-tight"
            href={getSitePageHref(site.slug, '')}
            prefetch={false}
          >
            {site.title}
          </Link>
          <SiteSearch siteId={site.id} siteSlug={site.slug} />
          <ThemeToggle />
          {isOwner ? (
            <Button
              aria-label="Open sharing settings"
              className="px-2 sm:px-3"
              onClick={() => setIsShareOpen(true)}
              size="sm"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Share</span>
            </Button>
          ) : null}
        </div>
      </header>

      <div className="mx-auto max-w-[88rem] px-4 sm:px-6 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10 xl:grid-cols-[15rem_minmax(0,1fr)_13rem]">
        <nav
          aria-label="Pages"
          className={cn(
            'site-sidebar py-6 lg:sticky lg:top-14 lg:block lg:max-h-[calc(100svh-3.5rem)] lg:self-start lg:overflow-y-auto',
            !isMenuOpen && 'hidden',
          )}
          id="site-navigation"
        >
          <SiteNav
            currentRoute={page.route}
            items={navigation}
            onNavigate={() => setIsMenuOpen(false)}
            siteSlug={site.slug}
          />
        </nav>

        <main className={cn('min-w-0 py-8', isMenuOpen && 'hidden lg:block')}>
          <article className="site-content mx-auto max-w-[46rem]">
            {page.hasTitle ? null : <h1>{page.title}</h1>}
            {/* renderSitePage sanitizes this HTML. */}
            <div dangerouslySetInnerHTML={{ __html: page.html }} />
          </article>

          <footer className="mx-auto mt-14 max-w-[46rem] border-t border-border pt-6 text-sm">
            <div className="flex justify-between gap-6">
              {previous ? (
                <Link
                  className="site-pager"
                  href={getSitePageHref(site.slug, previous.route)}
                  prefetch={false}
                >
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <ArrowLeft className="h-3 w-3" /> Previous
                  </span>
                  {previous.title}
                </Link>
              ) : null}
              {next ? (
                <Link
                  className="site-pager ml-auto text-right"
                  href={getSitePageHref(site.slug, next.route)}
                  prefetch={false}
                >
                  <span className="flex items-center justify-end gap-1 text-xs text-muted-foreground">
                    Next <ArrowRight className="h-3 w-3" />
                  </span>
                  {next.title}
                </Link>
              ) : null}
            </div>
            <p className="mt-10 text-xs text-muted-foreground">
              Published with{' '}
              <Link
                className="underline underline-offset-4"
                href="/"
                prefetch={false}
              >
                docscn
              </Link>
            </p>
          </footer>
        </main>

        {page.headings.length > 1 ? (
          <nav
            aria-label="On this page"
            className="sticky top-14 hidden max-h-[calc(100svh-3.5rem)] self-start overflow-y-auto py-10 text-sm xl:block"
          >
            <p className="mb-3 text-xs font-medium text-foreground">
              On this page
            </p>
            <ul className="space-y-2 text-muted-foreground">
              {page.headings.map((heading) => (
                <li
                  className={cn(heading.depth === 3 && 'pl-3')}
                  key={heading.id}
                >
                  <a
                    className="transition-colors hover:text-foreground"
                    href={`#${encodeURIComponent(heading.id)}`}
                  >
                    {heading.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </div>

      {isShareOpen ? (
        <ShareDialog
          artifactId={site.id}
          artifactTitle={site.title}
          initialShares={shares}
          initialVisibility={site.visibility}
          onChanged={() => router.refresh()}
          onClose={() => setIsShareOpen(false)}
          ownerLabel={site.ownerLabel}
        />
      ) : null}
    </div>
  );
}

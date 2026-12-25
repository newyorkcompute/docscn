'use client';

import { type ReactNode, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Menu, Share2, X } from 'lucide-react';
import type { ArtifactShare, ArtifactVisibility } from '@docscn/sdk';
import { getSitePageHref, type SiteNavItem } from '@docscn/sites';
import { Button, cn } from '@docscn/ui';
import { ShareDialog } from './share-dialog';
import { SiteSearch } from './site-search';
import { ThemeToggle } from './theme-toggle';

/** The route of the page in a path such as `/sites/my-docs/guide/setup`. */
function getCurrentRoute(pathname: string) {
  return pathname
    .split('/')
    .slice(3)
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    })
    .join('/');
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

export function SiteFrame({
  children,
  isOwner,
  navigation,
  shares,
  site,
}: {
  children: ReactNode;
  isOwner: boolean;
  navigation: SiteNavItem[];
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
  const currentRoute = getCurrentRoute(usePathname());
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);

  useEffect(() => setIsMenuOpen(false), [currentRoute]);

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
            currentRoute={currentRoute}
            items={navigation}
            onNavigate={() => setIsMenuOpen(false)}
            siteSlug={site.slug}
          />
        </nav>

        <div className={isMenuOpen ? 'hidden lg:contents' : 'contents'}>
          {children}
        </div>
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

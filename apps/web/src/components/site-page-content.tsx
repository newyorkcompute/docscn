import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { getSitePageHref, type RenderedSitePage } from '@docscn/sites';
import { cn } from '@docscn/ui';

interface PageLink {
  title: string;
  route: string;
}

export function SitePageContent({
  next,
  page,
  previous,
  siteSlug,
}: {
  next?: PageLink;
  page: RenderedSitePage & { title: string };
  previous?: PageLink;
  siteSlug: string;
}) {
  return (
    <>
      <main className="min-w-0 py-8">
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
                href={getSitePageHref(siteSlug, previous.route)}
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
                href={getSitePageHref(siteSlug, next.route)}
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
    </>
  );
}

import Link from 'next/link';
import { Button, Shell } from '@docscn/ui';
import { GITHUB_REPO_URL } from '../lib/constants';
import { GitHubIcon } from './github-icon';
import { SiteHeaderAuth } from './site-header-auth';
import { ThemeToggle } from './theme-toggle';
import { Wordmark } from './wordmark';

const linkClass = 'underline-offset-8 hover:underline hover:decoration-2';

export function SiteHeader() {
  return (
    <header className="app-header sticky top-0 z-50">
      <Shell className="flex h-[calc(4rem-2px)] items-center gap-6 py-0">
        <Link aria-label="docscn" href="/">
          <Wordmark />
        </Link>
        <nav
          aria-label="Main"
          className="hidden items-center gap-6 text-[0.9375rem] font-semibold md:flex"
        >
          <Link className={linkClass} href="/templates">
            Templates
          </Link>
          <Link className={linkClass} href="/publish">
            Guide
          </Link>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Button
            asChild
            className="hidden gap-2 md:inline-flex"
            size="sm"
            variant="outline"
          >
            <a
              aria-label="Star docscn on GitHub"
              href={GITHUB_REPO_URL}
              rel="noopener noreferrer"
              target="_blank"
            >
              <GitHubIcon />
              Star
            </a>
          </Button>
          <ThemeToggle variant="ghost" />
          <SiteHeaderAuth />
        </div>
      </Shell>
    </header>
  );
}

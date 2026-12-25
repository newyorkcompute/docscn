'use client';

import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import { getSitePageHref, type SiteSearchResult } from '@docscn/sites';
import { cn } from '@docscn/ui';

const searchDelayMs = 150;

function getResultHref(siteSlug: string, result: SiteSearchResult) {
  return `${getSitePageHref(siteSlug, result.route)}${
    result.anchor ? `#${encodeURIComponent(result.anchor)}` : ''
  }`;
}

export function SiteSearch({
  siteId,
  siteSlug,
}: {
  siteId: string;
  siteSlug: string;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SiteSearchResult[]>([]);
  const [status, setStatus] = useState<'idle' | 'done' | 'failed'>('idle');
  const [selected, setSelected] = useState(0);

  useEffect(() => {
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        dialogRef.current?.showModal();
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      setStatus('idle');
      return undefined;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/sites/${siteId}/search?q=${encodeURIComponent(query)}`,
          { signal: controller.signal },
        );

        if (!response.ok) {
          throw new Error(`Search failed with ${response.status}.`);
        }

        const payload = (await response.json()) as {
          results: SiteSearchResult[];
        };
        setResults(payload.results);
        setSelected(0);
        setStatus('done');
      } catch {
        if (!controller.signal.aborted) {
          setResults([]);
          setStatus('failed');
        }
      }
    }, searchDelayMs);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, siteId]);

  function open(result: SiteSearchResult) {
    dialogRef.current?.close();
    setQuery('');
    router.push(getResultHref(siteSlug, result));
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setSelected((current) =>
        Math.min(Math.max(current + step, 0), Math.max(results.length - 1, 0)),
      );
    }

    if (event.key === 'Enter' && results[selected]) {
      event.preventDefault();
      open(results[selected]);
    }
  }

  return (
    <>
      <button
        aria-label="Search docs"
        className="flex h-8 items-center gap-2 rounded-md border border-border bg-background/50 px-2.5 text-xs text-muted-foreground transition-colors hover:text-foreground sm:w-56"
        onClick={() => dialogRef.current?.showModal()}
        type="button"
      >
        <Search className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Search docs</span>
        <kbd className="ml-auto hidden font-mono text-[0.65rem] sm:inline">
          ⌘K
        </kbd>
      </button>

      <dialog
        aria-label="Search docs"
        className="app-popover mx-auto mt-[12vh] w-[min(38rem,calc(100vw-2rem))] rounded-xl p-0 text-foreground backdrop:bg-black/40"
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            dialogRef.current?.close();
          }
        }}
        ref={dialogRef}
      >
        <div className="flex items-center gap-3 border-b border-border px-4">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            aria-activedescendant={
              results[selected] ? `site-search-result-${selected}` : undefined
            }
            aria-controls="site-search-results"
            aria-expanded={results.length > 0}
            aria-label="Search docs"
            autoComplete="off"
            className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder="Search docs"
            role="combobox"
            value={query}
          />
        </div>
        <div
          className="max-h-[50vh] overflow-y-auto p-2"
          id="site-search-results"
          role="listbox"
        >
          {results.map((result, index) => (
            <a
              aria-selected={index === selected}
              className={cn(
                'block rounded-md px-3 py-2.5 text-sm',
                index === selected && 'bg-accent text-accent-foreground',
              )}
              href={getResultHref(siteSlug, result)}
              id={`site-search-result-${index}`}
              key={`${result.route}#${result.anchor ?? ''}-${index}`}
              onClick={(event) => {
                if (!event.metaKey && !event.ctrlKey && !event.shiftKey) {
                  event.preventDefault();
                  open(result);
                }
              }}
              onMouseMove={() => setSelected(index)}
              role="option"
              tabIndex={-1}
            >
              <span className="font-medium">{result.heading}</span>
              {result.heading === result.pageTitle ? null : (
                <span className="text-muted-foreground">
                  {' '}
                  in {result.pageTitle}
                </span>
              )}
              {result.snippet ? (
                <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                  {result.snippet}
                </span>
              ) : null}
            </a>
          ))}
          {results.length ? null : (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">
              {status === 'done'
                ? `No results for "${query}".`
                : status === 'failed'
                  ? 'Search is not working right now. Try again.'
                  : 'Type to search every page.'}
            </p>
          )}
        </div>
      </dialog>
    </>
  );
}

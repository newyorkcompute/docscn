import MiniSearch from 'minisearch';
import type { SitePage } from './pages';

export interface SiteSearchResult {
  route: string;
  anchor?: string;
  pageTitle: string;
  heading: string;
  snippet: string;
}

export type SiteSearch = (query: string) => SiteSearchResult[];

const maxResults = 20;
const snippetLength = 160;

function createSnippet(text: string, terms: string[]) {
  const lowerText = text.toLowerCase();
  const matches = terms
    .map((term) => lowerText.indexOf(term))
    .filter((position) => position >= 0);
  let start = matches.length ? Math.max(0, Math.min(...matches) - 40) : 0;

  if (start > 0) {
    start = text.indexOf(' ', start) + 1;
  }

  const end = start + snippetLength;

  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${
    end < text.length ? '…' : ''
  }`;
}

/** Results point at sections, so a match opens at the right heading. */
export function createSiteSearch(
  pages: Array<Pick<SitePage, 'route' | 'title' | 'sections'>>,
): SiteSearch {
  const documents = pages.flatMap((page) =>
    (page.sections.length ? page.sections : [{ title: '', text: '' }]).map(
      (section) => ({ page, section }),
    ),
  );
  const index = new MiniSearch({
    fields: ['pageTitle', 'heading', 'text'],
    searchOptions: {
      boost: { pageTitle: 2, heading: 3 },
      combineWith: 'AND',
      fuzzy: (term) => (term.length > 4 ? 0.2 : false),
      prefix: true,
    },
  });

  index.addAll(
    documents.map(({ page, section }, id) => ({
      id,
      pageTitle: page.title,
      heading: section.title,
      text: section.text,
    })),
  );

  return (query) =>
    index
      .search(query)
      .slice(0, maxResults)
      .map((result) => {
        const { page, section } = documents[result.id] as (typeof documents)[0];

        return {
          route: page.route,
          anchor: section.anchor,
          pageTitle: page.title,
          heading: section.title || page.title,
          snippet: createSnippet(section.text, result.terms),
        };
      });
}

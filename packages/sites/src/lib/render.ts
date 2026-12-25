import type { Root } from 'hast';
import { toString } from 'hast-util-to-string';
import rehypeHighlight from 'rehype-highlight';
import rehypeStringify from 'rehype-stringify';
import { unified } from 'unified';
import { visit } from 'unist-util-visit';
import {
  getSiteFileHref,
  getSitePageHref,
  resolveSiteLink,
  type SiteLinkIndex,
} from './links';
import { isHeading, parseMarkdown, splitFrontmatter } from './markdown';

export interface SiteHeading {
  id: string;
  title: string;
  depth: number;
}

export interface RenderedSitePage {
  html: string;
  headings: SiteHeading[];
  /** False when the page needs its title printed above the content. */
  hasTitle: boolean;
}

const finisher = unified().use(rehypeHighlight).use(rehypeStringify);
const sanitizedIdPrefix = 'user-content-';
/** A heading that only screen readers get. */
const footnotesHeadingId = `${sanitizedIdPrefix}footnote-label`;

export function renderSitePage(input: {
  siteSlug: string;
  path: string;
  source: string;
  index: SiteLinkIndex;
}): RenderedSitePage {
  const tree = parseMarkdown(splitFrontmatter(input.source).body);
  const headings: SiteHeading[] = [];
  const ids = new Set<string>();
  let hasTitle = false;

  visit(tree, 'element', (node) => {
    if (typeof node.properties['id'] === 'string') {
      ids.add(node.properties['id']);
    }
  });

  function rewrite(url: string) {
    // The sanitizer prefixes ids from raw HTML and footnotes, but not links.
    if (url.startsWith('#')) {
      const prefixed = `${sanitizedIdPrefix}${url.slice(1)}`;

      return !ids.has(url.slice(1)) && ids.has(prefixed) ? `#${prefixed}` : url;
    }

    const target = resolveSiteLink(input.path, url, input.index);

    if (target.kind === 'page') {
      return getSitePageHref(input.siteSlug, target.route) + target.suffix;
    }

    return target.kind === 'file'
      ? getSiteFileHref(input.siteSlug, target.path) + target.suffix
      : url;
  }

  visit(tree, 'element', (node) => {
    for (const name of ['href', 'src']) {
      const url = node.properties[name];

      if (typeof url === 'string') {
        node.properties[name] = rewrite(url);
      }
    }

    // `<source>` in a `<picture>`: "image.png 1x, image@2x.png 2x".
    const srcSet = node.properties['srcSet'];

    if (srcSet) {
      node.properties['srcSet'] = String(srcSet)
        .split(/,\s+/)
        .map((candidate) => {
          const [url = '', ...descriptor] = candidate.trim().split(/\s+/);
          return [rewrite(url), ...descriptor].join(' ');
        })
        .join(', ');
    }

    if (node.tagName === 'img') {
      node.properties['loading'] = 'lazy';
    }

    if (isHeading(node)) {
      const depth = Number(node.tagName.slice(1));
      const id = node.properties['id'];
      hasTitle ||= depth === 1;

      if (
        (depth === 2 || depth === 3) &&
        typeof id === 'string' &&
        id !== footnotesHeadingId
      ) {
        headings.push({ id, depth, title: toString(node).trim() });
      }
    }
  });

  return {
    html: finisher.stringify(finisher.runSync(tree) as Root),
    headings,
    hasTitle,
  };
}

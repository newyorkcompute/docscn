import { visit } from 'unist-util-visit';
import { createSiteLinkIndex, resolveSiteLink } from './links';
import {
  getSections,
  isHeading,
  parseMarkdown,
  splitFrontmatter,
  type SitePageSection,
} from './markdown';
import { humanizeSegment } from './navigation';
import { toString } from 'hast-util-to-string';

export type { SitePageSection };

export interface SitePageSummary {
  path: string;
  /** URL path inside the site. The home page is the empty string. */
  route: string;
  title: string;
  description?: string;
  order?: number;
}

export interface SitePage extends SitePageSummary {
  sections: SitePageSection[];
}

const maxWarnings = 50;

function stripExtension(path: string) {
  return path.slice(0, path.lastIndexOf('.'));
}

function indexRank(path: string) {
  const name = stripExtension(path.slice(path.lastIndexOf('/') + 1));

  return ['index', 'readme'].indexOf(name.toLowerCase()) + 1;
}

/**
 * `index.md` and `README.md` become their folder's page. When two files want
 * the same route, the later one keeps its file name in the URL.
 */
export function assignRoutes(paths: string[]): Map<string, string> {
  const routes = new Map<string, string>();
  const taken = new Set<string>();
  const ordered = [...paths].sort(
    (left, right) =>
      indexRank(left) - indexRank(right) || (left < right ? -1 : 1),
  );

  for (const path of ordered) {
    const stem = stripExtension(path);
    const folder = path.includes('/')
      ? path.slice(0, path.lastIndexOf('/'))
      : '';
    const route = [indexRank(path) ? folder : stem, stem].find(
      (candidate) => !taken.has(candidate),
    );

    routes.set(path, route ?? path);
    taken.add(route ?? path);
  }

  return routes;
}

export class SitePageError extends Error {}

/** Reads every page of a site and checks the links between its files. */
export function buildSitePages(input: {
  markdown: Array<{ path: string; source: string }>;
  filePaths: string[];
}): { pages: SitePage[]; warnings: string[] } {
  const routes = assignRoutes(input.markdown.map((file) => file.path));
  const warnings: string[] = [];
  const index = createSiteLinkIndex(
    [...routes].map(([path, route]) => ({ path, route })),
    input.filePaths,
  );

  const pages = input.markdown.map(({ path, source }): SitePage => {
    const { body, frontmatter, error } = splitFrontmatter(source);

    if (error) {
      warnings.push(`${path}: ${error}`);
    }

    let tree;

    try {
      tree = parseMarkdown(body);
    } catch {
      throw new SitePageError(`${path} could not be parsed as Markdown.`);
    }

    const route = routes.get(path) as string;
    let heading: string | undefined;

    visit(tree, 'element', (node) => {
      if (isHeading(node) && node.tagName === 'h1') {
        heading ??= toString(node).trim() || undefined;
      }

      for (const name of ['href', 'src']) {
        const url = node.properties[name];

        if (
          typeof url === 'string' &&
          resolveSiteLink(path, url, index).kind === 'missing'
        ) {
          warnings.push(`${path}: "${url}" does not match a published file.`);
        }
      }
    });

    return {
      path,
      route,
      title:
        frontmatter.title ??
        heading ??
        (route ? humanizeSegment(route.split('/').at(-1) as string) : 'Home'),
      description: frontmatter.description,
      order: frontmatter.order,
      sections: getSections(tree),
    };
  });

  return {
    pages,
    warnings:
      warnings.length > maxWarnings
        ? [
            ...warnings.slice(0, maxWarnings),
            `${warnings.length - maxWarnings} more warnings are not shown.`,
          ]
        : warnings,
  };
}

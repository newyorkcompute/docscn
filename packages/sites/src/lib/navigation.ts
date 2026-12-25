import type { SitePageSummary } from './pages';

export interface SiteNavItem {
  title: string;
  /** Missing for a folder that has no page of its own. */
  route?: string;
  children: SiteNavItem[];
}

interface NavNode {
  segment: string;
  page?: SitePageSummary;
  children: Map<string, NavNode>;
}

const collator = new Intl.Collator('en', {
  numeric: true,
  sensitivity: 'base',
});

/** Turns a file or folder name such as `02-getting-started` into a title. */
export function humanizeSegment(segment: string) {
  const words = segment
    .replace(/^\d+[-_. ]+(?=.)/, '')
    .replace(/[-_]+/g, ' ')
    .trim();

  return words ? words.charAt(0).toUpperCase() + words.slice(1) : segment;
}

function toNavItems(nodes: Iterable<NavNode>): SiteNavItem[] {
  return [...nodes]
    .sort((left, right) => {
      const leftOrder = left.page?.order ?? Infinity;
      const rightOrder = right.page?.order ?? Infinity;

      return leftOrder === rightOrder
        ? collator.compare(left.segment, right.segment)
        : leftOrder - rightOrder;
    })
    .map((node) => ({
      title: node.page?.title ?? humanizeSegment(node.segment),
      route: node.page?.route,
      children: toNavItems(node.children.values()),
    }));
}

/** Navigation mirrors the folders. The site's home page always comes first. */
export function buildSiteNavigation(pages: SitePageSummary[]): SiteNavItem[] {
  const root: NavNode = { segment: '', children: new Map() };

  for (const page of pages) {
    let node = root;

    for (const segment of page.route ? page.route.split('/') : []) {
      let child = node.children.get(segment);

      if (!child) {
        child = { segment, children: new Map() };
        node.children.set(segment, child);
      }

      node = child;
    }

    node.page = page;
  }

  const items = toNavItems(root.children.values());

  return root.page
    ? [{ title: root.page.title, route: '', children: [] }, ...items]
    : items;
}

/** Pages in reading order, for previous and next links. */
export function flattenSiteNavigation(
  items: SiteNavItem[],
): Array<{ title: string; route: string }> {
  return items.flatMap(({ title, route, children }) => [
    ...(route === undefined ? [] : [{ title, route }]),
    ...flattenSiteNavigation(children),
  ]);
}

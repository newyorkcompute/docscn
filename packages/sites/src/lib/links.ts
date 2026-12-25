export interface SiteLinkIndex {
  /** Page file path to route. */
  routesByPath: Map<string, string>;
  routes: Set<string>;
  filePaths: Set<string>;
}

export type SiteLinkTarget =
  | { kind: 'page'; route: string; suffix: string }
  | { kind: 'file'; path: string; suffix: string }
  | { kind: 'missing' }
  /** Another website, or an anchor on the same page. */
  | { kind: 'other' };

export function createSiteLinkIndex(
  pages: Array<{ path: string; route: string }>,
  filePaths: Iterable<string>,
): SiteLinkIndex {
  return {
    routesByPath: new Map(pages.map((page) => [page.path, page.route])),
    routes: new Set(pages.map((page) => page.route)),
    filePaths: new Set(filePaths),
  };
}

function resolvePath(fromPath: string, target: string) {
  const segments = target.startsWith('/')
    ? []
    : fromPath.split('/').slice(0, -1);

  for (const segment of target.split('/')) {
    if (segment === '..') {
      if (!segments.length) {
        return undefined;
      }

      segments.pop();
    } else if (segment && segment !== '.') {
      segments.push(segment);
    }
  }

  return segments.join('/');
}

function decodePath(path: string) {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/** Resolves a link the way it works between the files on disk. */
export function resolveSiteLink(
  fromPath: string,
  url: string,
  index: SiteLinkIndex,
): SiteLinkTarget {
  if (!url || /^(#|\?|\/\/|[a-z][a-z0-9+.-]*:)/i.test(url)) {
    return { kind: 'other' };
  }

  const suffixStart = url.search(/[?#]/);
  const suffix = suffixStart === -1 ? '' : url.slice(suffixStart);
  const path = resolvePath(
    fromPath,
    decodePath(suffixStart === -1 ? url : url.slice(0, suffixStart)),
  );

  if (path === undefined) {
    return { kind: 'missing' };
  }

  const pageRoute = index.routesByPath.get(path);

  if (pageRoute !== undefined) {
    return { kind: 'page', route: pageRoute, suffix };
  }

  if (index.filePaths.has(path)) {
    return { kind: 'file', path, suffix };
  }

  return index.routes.has(path)
    ? { kind: 'page', route: path, suffix }
    : { kind: 'missing' };
}

function encodeSitePath(path: string) {
  return path.split('/').map(encodeURIComponent).join('/');
}

export function getSitePageHref(siteSlug: string, route: string) {
  return `/sites/${siteSlug}${route ? `/${encodeSitePath(route)}` : ''}`;
}

export function getSiteFileHref(siteSlug: string, path: string) {
  return `/site-files/${siteSlug}/${encodeSitePath(path)}`;
}

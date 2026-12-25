const mebibyte = 1024 * 1024;

export const siteLimits = {
  files: 1000,
  /** Serverless hosts such as Vercel reject request bodies over 4.5 MB. */
  fileBytes: 4 * mebibyte,
  batchFiles: 100,
  batchBytes: 4 * mebibyte,
  pageBytes: mebibyte,
  totalBytes: 50 * mebibyte,
  pathLength: 512,
};

const markdownExtensions = new Set(['md', 'markdown']);

const contentTypes: Record<string, string> = {
  avif: 'image/avif',
  csv: 'text/csv; charset=utf-8',
  gif: 'image/gif',
  ico: 'image/x-icon',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  json: 'application/json; charset=utf-8',
  markdown: 'text/markdown; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
  mp3: 'audio/mpeg',
  mp4: 'video/mp4',
  pdf: 'application/pdf',
  png: 'image/png',
  svg: 'image/svg+xml',
  txt: 'text/plain; charset=utf-8',
  webm: 'video/webm',
  webp: 'image/webp',
  yaml: 'text/plain; charset=utf-8',
  yml: 'text/plain; charset=utf-8',
  zip: 'application/zip',
};

export const siteFileExtensions = Object.keys(contentTypes);

function getExtension(path: string) {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');

  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

/** Undefined when docscn does not host this type of file. */
export function getSiteContentType(path: string): string | undefined {
  const extension = getExtension(path);

  return Object.hasOwn(contentTypes, extension)
    ? contentTypes[extension]
    : undefined;
}

export function isMarkdownPath(path: string) {
  return markdownExtensions.has(getExtension(path));
}

/** Site paths are relative, use forward slashes, and stay inside the site. */
export function isValidSitePath(path: string) {
  return (
    path.length > 0 &&
    path.length <= siteLimits.pathLength &&
    // eslint-disable-next-line no-control-regex
    !/[\\\u0000-\u001f\u007f]/.test(path) &&
    path
      .split('/')
      .every((segment) => segment && segment !== '.' && segment !== '..')
  );
}

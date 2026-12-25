import { setImmediate as yieldToOtherRequests } from 'node:timers/promises';
import {
  findSiteBlobs,
  isDatabaseConfigured,
  readSiteBlob,
  type SiteBlob,
} from '@docscn/db';
import {
  buildSitePages,
  getSiteContentType,
  isMarkdownPath,
  isValidSitePath,
  parseSitePage,
  siteLimits,
  SitePageError,
  type ParsedSitePage,
  type SitePage,
} from '@docscn/sites';
import type { RequestPrincipal } from './publisher';

const megabyte = 1024 * 1024;
const defaultStorageLimitMb = 500;
const readConcurrency = 16;

export const sha256Pattern = /^[0-9a-f]{64}$/;

export interface PreparedSite {
  files: Array<{ path: string; blobId: string }>;
  pages: SitePage[];
  warnings: string[];
}

export function getSiteStorageLimitBytes() {
  const limitMb = Number(process.env['DOCSCN_SITE_STORAGE_LIMIT_MB']);

  return (limitMb > 0 ? limitMb : defaultStorageLimitMb) * megabyte;
}

/** Docs sites need an account to own the files and a database to keep them. */
export function rejectSitePublisher(
  principal: RequestPrincipal | undefined,
  hasToken: boolean,
): Response | undefined {
  if (!principal) {
    return Response.json(
      {
        error: hasToken
          ? 'Invalid API key.'
          : 'Sign in to publish a docs site.',
      },
      { status: 401 },
    );
  }

  return isDatabaseConfigured()
    ? undefined
    : Response.json(
        { error: 'Docs sites need a database. Set DATABASE_URL.' },
        { status: 503 },
      );
}

function reject(error: string, status = 400) {
  return Response.json({ error }, { status });
}

export function createStorageFullResponse(limitBytes: number) {
  return reject(
    `Your docs sites use all ${limitBytes / megabyte} MB of your storage.`,
    507,
  );
}

function parseFiles(value: unknown) {
  if (!Array.isArray(value) || !value.length) {
    return 'Send at least one file.';
  }

  if (value.length > siteLimits.files) {
    return `A docs site can have up to ${siteLimits.files} files.`;
  }

  const files = new Map<string, string>();

  for (const item of value as Array<Record<string, unknown> | null>) {
    const path = item?.path;
    const sha256 = item?.sha256;

    if (typeof path !== 'string' || !isValidSitePath(path)) {
      return `Invalid file path: ${JSON.stringify(path)}.`;
    }

    if (!getSiteContentType(path)) {
      return `Docs sites cannot host this type of file: ${path}.`;
    }

    if (typeof sha256 !== 'string' || !sha256Pattern.test(sha256)) {
      return `Invalid sha256 for ${path}.`;
    }

    if (files.has(path)) {
      return `Duplicate file path: ${path}.`;
    }

    files.set(path, sha256);
  }

  return files;
}

const parsedPagesLimitBytes = 32 * megabyte;
let parsedPagesBytes = 0;
/**
 * Recently parsed pages by content hash, so publishing a small change does not
 * parse the whole site again.
 */
const parsedPages = new Map<string, { page: ParsedSitePage; bytes: number }>();

function getParsedPage(sha256: string) {
  const entry = parsedPages.get(sha256);

  if (entry) {
    // Re-inserting keeps the most recently used pages at the end.
    parsedPages.delete(sha256);
    parsedPages.set(sha256, entry);
  }

  return entry?.page;
}

function saveParsedPage(sha256: string, page: ParsedSitePage, bytes: number) {
  parsedPagesBytes += bytes - (parsedPages.get(sha256)?.bytes ?? 0);
  parsedPages.delete(sha256);
  parsedPages.set(sha256, { page, bytes });

  for (const [oldest, entry] of parsedPages) {
    if (parsedPagesBytes <= parsedPagesLimitBytes) {
      break;
    }

    parsedPages.delete(oldest);
    parsedPagesBytes -= entry.bytes;
  }
}

async function readPages(files: Array<{ path: string; blob: SiteBlob }>) {
  const pages = new Map<string, ParsedSitePage>();
  const unread: typeof files = [];

  for (const file of files) {
    const page = getParsedPage(file.blob.sha256);

    if (page) {
      pages.set(file.path, page);
    } else {
      unread.push(file);
    }
  }

  for (let start = 0; start < unread.length; start += readConcurrency) {
    const batch = await Promise.all(
      unread
        .slice(start, start + readConcurrency)
        .map(async ({ path, blob }) => ({
          path,
          blob,
          source: new TextDecoder().decode(await readSiteBlob(blob.id)),
        })),
    );

    for (const { path, blob, source } of batch) {
      const page = parseSitePage(path, source);

      pages.set(path, page);
      saveParsedPage(blob.sha256, page, blob.size);
      // Parsing a large site takes seconds, which would block everyone else.
      await yieldToOtherRequests();
    }
  }

  return files.map(({ path }) => ({
    path,
    page: pages.get(path) as ParsedSitePage,
  }));
}

/**
 * Checks a file list and reads its pages. Answers 409 with the hashes to upload
 * when some files are not stored yet.
 */
export async function prepareSite(
  ownerUserId: string,
  value: unknown,
): Promise<PreparedSite | Response> {
  const files = parseFiles(value);

  if (typeof files === 'string') {
    return reject(files);
  }

  const paths = [...files.keys()];
  const markdownPaths = paths.filter(isMarkdownPath);

  if (!markdownPaths.length) {
    return reject('A docs site needs at least one Markdown file.');
  }

  const sha256s = [...new Set(files.values())];
  const blobs = new Map(
    (await findSiteBlobs(ownerUserId, sha256s)).map((blob) => [
      blob.sha256,
      blob,
    ]),
  );
  const missing = sha256s.filter((sha256) => !blobs.has(sha256));

  if (missing.length) {
    return Response.json(
      { error: 'Upload the missing files, then publish again.', missing },
      { status: 409 },
    );
  }

  const getBlob = (path: string) => {
    const blob = blobs.get(files.get(path) ?? '');

    if (!blob) {
      throw new Error(`No stored file for ${path}.`);
    }

    return blob;
  };
  const totalBytes = paths.reduce(
    (total, path) => total + getBlob(path).size,
    0,
  );

  if (totalBytes > siteLimits.totalBytes) {
    return reject(
      `A docs site can be up to ${siteLimits.totalBytes / megabyte} MB.`,
      413,
    );
  }

  const largePage = markdownPaths.find(
    (path) => getBlob(path).size > siteLimits.pageBytes,
  );

  if (largePage) {
    return reject(
      `Markdown files can be up to ${siteLimits.pageBytes / megabyte} MB: ${largePage}.`,
      413,
    );
  }

  try {
    const markdown = await readPages(
      markdownPaths.map((path) => ({ path, blob: getBlob(path) })),
    );

    return {
      ...buildSitePages({ markdown, filePaths: paths }),
      files: paths.map((path) => ({ path, blobId: getBlob(path).id })),
    };
  } catch (error) {
    if (error instanceof SitePageError) {
      return reject(error.message);
    }

    throw error;
  }
}

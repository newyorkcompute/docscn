import { createHash } from 'node:crypto';
import { saveSiteBlobs } from '@docscn/db';
import { siteLimits } from '@docscn/sites';
import { getRequestPrincipal, hasBearerToken } from '../../../lib/publisher';
import {
  createStorageFullResponse,
  getSiteStorageLimitBytes,
  rejectSitePublisher,
} from '../../../lib/site-publishing';

/** Room for the multipart headers around the files. */
const maxBodyBytes = siteLimits.batchBytes + 128 * 1024;

/** Uploads many small files at once, which saves a round trip for each. */
export async function POST(request: Request) {
  const principal = await getRequestPrincipal(request);
  const rejection = rejectSitePublisher(principal, hasBearerToken(request));

  if (rejection || !principal) {
    return rejection;
  }

  const tooLarge = () =>
    Response.json(
      {
        error: `Send up to ${siteLimits.batchFiles} files and ${siteLimits.batchBytes / 1024 / 1024} MB at once.`,
      },
      { status: 413 },
    );
  const contentLength = request.headers.get('content-length');

  // Parsing reads the whole body into memory, so its size must be known first.
  if (!contentLength) {
    return Response.json(
      { error: 'Send a Content-Length header.' },
      { status: 411 },
    );
  }

  if (Number(contentLength) > maxBodyBytes) {
    return tooLarge();
  }

  const form = await request.formData().catch(() => undefined);
  const files = form?.getAll('files') ?? [];

  if (!files.length || files.some((file) => typeof file === 'string')) {
    return Response.json(
      { error: 'Send the files as multipart form data in "files".' },
      { status: 400 },
    );
  }

  if (files.length > siteLimits.batchFiles) {
    return tooLarge();
  }

  const blobs = await Promise.all(
    (files as File[]).map(async (file) => {
      const bytes = new Uint8Array(await file.arrayBuffer());

      return {
        sha256: createHash('sha256').update(bytes).digest('hex'),
        bytes,
      };
    }),
  );
  const storageLimitBytes = getSiteStorageLimitBytes();
  const saved = await saveSiteBlobs({
    ownerUserId: principal.userId,
    blobs,
    storageLimitBytes,
  });

  return saved
    ? Response.json(
        { sha256s: blobs.map((blob) => blob.sha256) },
        { status: 201 },
      )
    : createStorageFullResponse(storageLimitBytes);
}

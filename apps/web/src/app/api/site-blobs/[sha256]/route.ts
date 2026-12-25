import { createHash } from 'node:crypto';
import { saveSiteBlob } from '@docscn/db';
import { siteLimits } from '@docscn/sites';
import { getRequestPrincipal, hasBearerToken } from '../../../../lib/publisher';
import {
  getSiteStorageLimitBytes,
  rejectSitePublisher,
  sha256Pattern,
} from '../../../../lib/site-publishing';

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ sha256: string }> },
) {
  const { sha256 } = await params;
  const principal = await getRequestPrincipal(request);
  const rejection = rejectSitePublisher(principal, hasBearerToken(request));

  if (rejection || !principal) {
    return rejection;
  }

  const tooLarge = () =>
    Response.json(
      {
        error: `Files can be up to ${siteLimits.fileBytes / 1024 / 1024} MB.`,
      },
      { status: 413 },
    );

  if (Number(request.headers.get('content-length')) > siteLimits.fileBytes) {
    return tooLarge();
  }

  const bytes = new Uint8Array(await request.arrayBuffer());

  if (bytes.length > siteLimits.fileBytes) {
    return tooLarge();
  }

  if (
    !sha256Pattern.test(sha256) ||
    createHash('sha256').update(bytes).digest('hex') !== sha256
  ) {
    return Response.json(
      { error: 'The file does not match its sha256.' },
      { status: 400 },
    );
  }

  const storageLimitBytes = getSiteStorageLimitBytes();
  const saved = await saveSiteBlob({
    ownerUserId: principal.userId,
    sha256,
    bytes,
    storageLimitBytes,
  });

  return saved
    ? Response.json({ sha256 }, { status: 201 })
    : Response.json(
        {
          error: `Your docs sites use all ${storageLimitBytes / 1024 / 1024} MB of your storage.`,
        },
        { status: 507 },
      );
}

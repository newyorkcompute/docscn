import { NextResponse } from 'next/server';
import {
  HtmlStorageFullError,
  listArtifacts,
  publishArtifact,
} from '@docscn/db';
import {
  artifactKinds,
  type ArtifactKind,
  type ArtifactVisibility,
  type CreateArtifactInput,
  visibilityOptions,
} from '@docscn/sdk';
import { isAnonymousPublishingAllowed } from '../../../lib/anonymous-publishing';
import { getAppOrigin } from '../../../lib/app-origin';
import {
  artifactHtmlMaxBytes,
  artifactTitleMaxLength,
  findTooLongText,
  getHtmlStorageLimitBytes,
  getUtf8ByteLength,
  nameMaxLength,
  summaryMaxLength,
} from '../../../lib/artifact-limits';
import { isIntegrationSource, isString } from '../../../lib/payload';
import { getRequestPrincipal, hasBearerToken } from '../../../lib/publisher';
import { getClientIp, hitRateLimit } from '../../../lib/rate-limit';
import { htmlJsonMaxBytes, readJson } from '../../../lib/request-body';

const anonymousPublishLimit = 20;
const anonymousPublishWindowMs = 60 * 60 * 1000;

function hitAnonymousPublishLimit(request: Request) {
  const key = getClientIp(request);
  return hitRateLimit(
    `anonymous-publish:${key}`,
    anonymousPublishLimit,
    anonymousPublishWindowMs,
  );
}

function parseCreateArtifactInput(
  body: unknown,
): CreateArtifactInput | undefined {
  if (!body || typeof body !== 'object') {
    return undefined;
  }

  const candidate = body as Record<string, unknown>;

  if (
    !isString(candidate.title) ||
    !isString(candidate.description) ||
    !isString(candidate.html) ||
    !isString(candidate.authorName)
  ) {
    return undefined;
  }

  const visibility = candidate.visibility as ArtifactVisibility;
  const kind = candidate.kind as ArtifactKind;

  if (
    !visibilityOptions.includes(visibility) ||
    !artifactKinds.includes(kind)
  ) {
    return undefined;
  }

  if (!candidate.html.toLowerCase().includes('<html')) {
    return undefined;
  }

  return {
    title: candidate.title,
    description: candidate.description,
    html: candidate.html,
    visibility,
    authorName: candidate.authorName,
    source: isIntegrationSource(candidate.source) ? candidate.source : 'web',
    kind,
  };
}

export async function GET(request: Request) {
  const principal = await getRequestPrincipal(request);

  if (!principal && hasBearerToken(request)) {
    return NextResponse.json({ error: 'Invalid API key.' }, { status: 401 });
  }

  return NextResponse.json({
    artifacts: await listArtifacts({
      viewerUserId: principal?.userId,
      viewerEmail: principal?.verifiedEmail,
    }),
  });
}

export async function POST(request: Request) {
  const principal = await getRequestPrincipal(request);

  if (!principal && hasBearerToken(request)) {
    return NextResponse.json({ error: 'Invalid API key.' }, { status: 401 });
  }

  if (!principal && !isAnonymousPublishingAllowed()) {
    return NextResponse.json(
      {
        error: `Sign in to publish. In a terminal, run: docscn login --host ${new URL(getAppOrigin()).origin}`,
      },
      { status: 401 },
    );
  }

  const input = parseCreateArtifactInput(
    await readJson(request, htmlJsonMaxBytes),
  );

  if (!input) {
    return NextResponse.json(
      { error: 'Invalid artifact publish payload.' },
      { status: 400 },
    );
  }

  const tooLong = findTooLongText([
    ['Title', input.title.trim(), artifactTitleMaxLength],
    ['Description', input.description, summaryMaxLength],
    ['Author name', input.authorName, nameMaxLength],
  ]);

  if (tooLong) {
    return NextResponse.json({ error: tooLong }, { status: 400 });
  }

  if (getUtf8ByteLength(input.html) > artifactHtmlMaxBytes) {
    return NextResponse.json(
      { error: 'HTML must be 1 MB or smaller.' },
      { status: 413 },
    );
  }

  if (!principal) {
    if (await hitAnonymousPublishLimit(request)) {
      return NextResponse.json(
        {
          error:
            'Anonymous publish limit reached. Sign in to publish more artifacts.',
        },
        { status: 429 },
      );
    }
  }

  try {
    const published = await publishArtifact(
      {
        ...input,
        visibility: principal ? input.visibility : 'unlisted',
        authorName:
          principal?.kind === 'session'
            ? principal.name || input.authorName
            : input.authorName,
        ownerUserId: principal?.userId,
      },
      { htmlStorageLimitBytes: getHtmlStorageLimitBytes() },
    );

    return NextResponse.json(published, { status: 201 });
  } catch (error) {
    if (error instanceof HtmlStorageFullError) {
      return NextResponse.json({ error: error.message }, { status: 507 });
    }

    throw error;
  }
}

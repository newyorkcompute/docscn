import { NextResponse } from 'next/server';
import {
  canCommentOnArtifact,
  createReviewThread,
  findArtifactOutline,
} from '@docscn/db';
import type {
  CreateReviewThreadInput,
  ReviewAnchor,
  ReviewThreadStatus,
} from '@docscn/sdk';
import {
  anchorTextMaxLength,
  artifactTitleMaxLength,
  commentMaxLength,
  findTooLongText,
  nameMaxLength,
} from '../../../../../lib/artifact-limits';
import { handOffIfAgentMentioned } from '../../../../../lib/handoffs';
import { notifyAboutComment } from '../../../../../lib/notify';
import { isString } from '../../../../../lib/payload';
import {
  getCommentAuthor,
  getRequestPrincipal,
  hasBearerToken,
  rejectTooManyComments,
} from '../../../../../lib/publisher';
import { readJson } from '../../../../../lib/request-body';

function isThreadStatus(value: unknown): value is ReviewThreadStatus {
  return value === 'open' || value === 'needs-revision' || value === 'resolved';
}

function parseAnchorCoordinate(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function parseAnchorKind(value: unknown): ReviewAnchor['kind'] | undefined {
  return value === 'point' || value === 'text' || value === 'element'
    ? value
    : undefined;
}

function parseAnchorRect(value: unknown): ReviewAnchor['rect'] | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const x = parseAnchorCoordinate(value['x']);
  const y = parseAnchorCoordinate(value['y']);
  const width = parseAnchorCoordinate(value['width']);
  const height = parseAnchorCoordinate(value['height']);

  return x !== undefined &&
    y !== undefined &&
    width !== undefined &&
    height !== undefined
    ? { x, y, width, height }
    : undefined;
}

function parseAnchorText(value: unknown) {
  return isString(value) ? value.slice(0, anchorTextMaxLength) : undefined;
}

function parseReviewAnchor(
  body: Record<string, unknown>,
): ReviewAnchor | undefined {
  if (isRecord(body['anchor']) && isString(body['anchor']['label'])) {
    return {
      label: body['anchor']['label'].slice(0, anchorTextMaxLength),
      kind: parseAnchorKind(body['anchor']['kind']),
      selector: parseAnchorText(body['anchor']['selector']),
      quote: parseAnchorText(body['anchor']['quote']),
      elementLabel: parseAnchorText(body['anchor']['elementLabel']),
      x: parseAnchorCoordinate(body['anchor']['x']),
      y: parseAnchorCoordinate(body['anchor']['y']),
      rect: parseAnchorRect(body['anchor']['rect']),
    };
  }

  return isString(body['anchorLabel'])
    ? {
        label: body['anchorLabel'].slice(0, anchorTextMaxLength),
        kind: parseAnchorKind(body['anchorKind']) ?? 'point',
        selector: parseAnchorText(body['anchorSelector']),
        quote: parseAnchorText(body['anchorQuote']),
        elementLabel: parseAnchorText(body['anchorElementLabel']),
        x: parseAnchorCoordinate(body['anchorX']),
        y: parseAnchorCoordinate(body['anchorY']),
        rect: parseAnchorRect(body['anchorRect']),
      }
    : undefined;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ artifactId: string }> },
) {
  const { artifactId } = await params;
  const principal = await getRequestPrincipal(request);

  if (!principal) {
    return NextResponse.json(
      {
        error: hasBearerToken(request)
          ? 'Invalid API key.'
          : 'Sign in to review artifacts.',
      },
      { status: 401 },
    );
  }

  const artifact = await findArtifactOutline(artifactId, {
    includeUnlisted: true,
    viewerUserId: principal.userId,
    viewerEmail: principal.verifiedEmail,
  });

  if (!artifact) {
    return NextResponse.json({ error: 'Artifact not found.' }, { status: 404 });
  }

  if (
    !(await canCommentOnArtifact(artifact, {
      includeUnlisted: true,
      viewerUserId: principal.userId,
      viewerEmail: principal.verifiedEmail,
    }))
  ) {
    return NextResponse.json(
      { error: 'You need commenter access to review this artifact.' },
      { status: 403 },
    );
  }

  const body = await readJson(request);

  const author = body && getCommentAuthor(principal, body);

  if (!author || !isString(body.title) || !isString(body.body)) {
    return NextResponse.json(
      { error: 'Invalid review thread payload.' },
      { status: 400 },
    );
  }

  const requestedChange = isString(body.requestedChange)
    ? body.requestedChange
    : undefined;
  const tooLong = findTooLongText([
    ['Title', body.title, artifactTitleMaxLength],
    ['Comment', body.body, commentMaxLength],
    ['Requested change', requestedChange, commentMaxLength],
    ['Author name', author.name, nameMaxLength],
  ]);

  if (tooLong) {
    return NextResponse.json({ error: tooLong }, { status: 400 });
  }

  const revisionId = isString(body.revisionId)
    ? body.revisionId
    : artifact.currentRevisionId;

  if (!artifact.revisions.some((revision) => revision.id === revisionId)) {
    return NextResponse.json({ error: 'Revision not found.' }, { status: 404 });
  }

  const rejection = await rejectTooManyComments(principal);

  if (rejection) {
    return rejection;
  }

  const input: CreateReviewThreadInput = {
    artifactId: artifact.id,
    revisionId,
    title: body.title,
    body: body.body,
    authorName: author.name,
    authorRole: author.role,
    authorUserId: principal.userId,
    status: isThreadStatus(body.status) ? body.status : 'open',
    requestedChange,
    anchor: parseReviewAnchor(body),
  };

  const thread = await createReviewThread(input);
  const [comment] = thread.comments;

  if (comment) {
    await notifyAboutComment({
      artifact,
      threadId: thread.id,
      isNewThread: true,
      body: comment.body,
      actor: comment.author,
      principal,
    });
  }

  const handoff = await handOffIfAgentMentioned({
    artifact,
    threadId: thread.id,
    body: input.body,
    principal,
  });

  return NextResponse.json({ thread, handoff }, { status: 201 });
}

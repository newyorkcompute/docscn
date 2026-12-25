import { NextResponse } from 'next/server';
import {
  canCommentOnArtifact,
  createReviewComment,
  findArtifactOutline,
  findReviewThread,
} from '@docscn/db';
import type { ActorRole, CreateReviewCommentInput } from '@docscn/sdk';
import { handOffIfAgentMentioned } from '../../../../../lib/handoffs';
import { notifyAboutComment } from '../../../../../lib/notify';
import {
  getRequestPrincipal,
  hasBearerToken,
} from '../../../../../lib/publisher';

function isString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isActorRole(value: unknown): value is ActorRole {
  return value === 'human' || value === 'agent' || value === 'system';
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ threadId: string }> },
) {
  const { threadId } = await params;
  const principal = await getRequestPrincipal(request);

  if (!principal) {
    return NextResponse.json(
      {
        error: hasBearerToken(request)
          ? 'Invalid API key.'
          : 'Sign in to comment on artifacts.',
      },
      { status: 401 },
    );
  }

  const thread = await findReviewThread(threadId);

  if (!thread) {
    return NextResponse.json(
      { error: 'Review thread not found.' },
      { status: 404 },
    );
  }

  const artifact = await findArtifactOutline(thread.artifactId, {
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
      { error: 'You need commenter access to comment on this artifact.' },
      { status: 403 },
    );
  }

  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;

  if (!body || !isString(body.body) || !isString(body.authorName)) {
    return NextResponse.json(
      { error: 'Invalid review comment payload.' },
      { status: 400 },
    );
  }

  const input: CreateReviewCommentInput = {
    threadId,
    body: body.body,
    authorName:
      principal.kind === 'session'
        ? principal.name || body.authorName
        : body.authorName,
    role: isActorRole(body.role)
      ? body.role
      : principal.kind === 'api-key'
        ? 'agent'
        : 'human',
    authorUserId: principal.userId,
  };
  const comment = await createReviewComment(input);

  await notifyAboutComment({
    artifact,
    threadId,
    isNewThread: false,
    body: comment.body,
    actor: comment.author,
    principal,
  });

  const handoff = await handOffIfAgentMentioned({
    artifact,
    threadId,
    body: comment.body,
    principal,
  });

  return NextResponse.json({ comment, handoff }, { status: 201 });
}

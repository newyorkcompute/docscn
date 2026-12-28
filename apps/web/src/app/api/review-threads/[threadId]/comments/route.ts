import { NextResponse } from 'next/server';
import {
  canCommentOnArtifact,
  createReviewComment,
  findArtifactOutline,
  findReviewThread,
} from '@docscn/db';
import type { CreateReviewCommentInput } from '@docscn/sdk';
import {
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

  const body = await readJson(request);

  const author = body && getCommentAuthor(principal, body);

  if (!author || !isString(body.body)) {
    return NextResponse.json(
      { error: 'Invalid review comment payload.' },
      { status: 400 },
    );
  }

  const tooLong = findTooLongText([
    ['Comment', body.body, commentMaxLength],
    ['Author name', author.name, nameMaxLength],
  ]);

  if (tooLong) {
    return NextResponse.json({ error: tooLong }, { status: 400 });
  }

  const rejection = await rejectTooManyComments(principal);

  if (rejection) {
    return rejection;
  }

  const input: CreateReviewCommentInput = {
    threadId,
    body: body.body,
    authorName: author.name,
    role: author.role,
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

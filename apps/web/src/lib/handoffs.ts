import { NextResponse } from 'next/server';
import {
  canMutateArtifact,
  createAgentHandoff,
  findAgentHandoff,
  findArtifact,
  listReviewThreads,
} from '@docscn/db';
import {
  agentMentionName,
  buildAgentFeedbackContext,
  findMentions,
  formatAgentFeedbackPrompt,
  type AgentHandoff,
  type AgentHandoffTask,
  type Artifact,
  type ReviewComment,
  type ReviewThread,
} from '@docscn/sdk';
import {
  getRequestPrincipal,
  hasBearerToken,
  type RequestPrincipal,
} from './publisher';

function isAfterHandoff(comment: ReviewComment, handoff: AgentHandoff) {
  return Date.parse(comment.createdAt) > Date.parse(handoff.createdAt);
}

/**
 * Builds the agent's instructions from the current revision. Comments added
 * after the owner sent the threads are left out, because the owner has not
 * approved them for the agent. Returns undefined when every thread is resolved.
 */
export function buildHandoffTask(
  artifact: Artifact,
  handoff: AgentHandoff,
  threads: ReviewThread[],
): AgentHandoffTask | undefined {
  const context = buildAgentFeedbackContext(
    artifact,
    artifact.currentRevisionId,
    threads
      .filter((thread) => handoff.threadIds.includes(thread.id))
      .map((thread) => ({
        ...thread,
        comments: thread.comments.filter(
          (comment) => !isAfterHandoff(comment, handoff),
        ),
      })),
  );
  const revision = artifact.revisions.find(
    (candidate) => candidate.id === artifact.currentRevisionId,
  );

  if (!context?.openThreads.length || !revision) {
    return undefined;
  }

  return {
    handoff,
    artifact: {
      id: artifact.id,
      slug: artifact.slug,
      title: artifact.metadata.title,
    },
    prompt: formatAgentFeedbackPrompt(context),
    html: revision.html,
  };
}

/** Threads a finished handoff resolves: those without newer human comments. */
export async function listHandoffResolvedThreadIds(handoff: AgentHandoff) {
  return (await listReviewThreads(handoff.artifactId))
    .filter(
      (thread) =>
        handoff.threadIds.includes(thread.id) &&
        !thread.comments.some(
          (comment) =>
            comment.role === 'human' && isAfterHandoff(comment, handoff),
        ),
    )
    .map((thread) => thread.id);
}

/**
 * Sends a thread to the agent when the owner mentions it. Only the owner can:
 * the agent acts with their access. API keys cannot, so agents never trigger
 * themselves.
 */
export async function handOffIfAgentMentioned(input: {
  artifact: Artifact;
  threadId: string;
  body: string;
  principal: RequestPrincipal;
}) {
  if (
    input.principal.kind !== 'session' ||
    !canMutateArtifact(input.artifact, input.principal.userId) ||
    !findMentions(input.body, [agentMentionName]).size
  ) {
    return undefined;
  }

  return createAgentHandoff({
    artifactId: input.artifact.id,
    requestedByUserId: input.principal.userId,
    threadIds: [input.threadId],
  });
}

/** Resolves a handoff that the caller owns, or the error to respond with. */
export async function getOwnedHandoff(request: Request, handoffId: string) {
  const principal = await getRequestPrincipal(request);

  if (!principal) {
    return {
      response: NextResponse.json(
        {
          error: hasBearerToken(request)
            ? 'Invalid API key.'
            : 'Sign in to manage agent handoffs.',
        },
        { status: 401 },
      ),
    };
  }

  const handoff = await findAgentHandoff(handoffId);
  const artifact =
    handoff &&
    (await findArtifact(handoff.artifactId, {
      viewerUserId: principal.userId,
    }));

  // Handoffs of other owners look the same as missing ones.
  if (!artifact || !canMutateArtifact(artifact, principal.userId)) {
    return {
      response: NextResponse.json(
        { error: 'Handoff not found.' },
        { status: 404 },
      ),
    };
  }

  return { artifact, handoff, principal };
}

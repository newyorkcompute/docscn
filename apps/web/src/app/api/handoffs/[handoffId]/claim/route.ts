import { NextResponse } from 'next/server';
import {
  claimAgentHandoff,
  findArtifactOutline,
  getArtifactRevision,
  listReviewThreads,
  updateAgentHandoff,
} from '@docscn/db';
import { buildHandoffTask, getOwnedHandoff } from '../../../../../lib/handoffs';
import { loadHtmlOrReject } from '../../../../../lib/revision-html';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ handoffId: string }> },
) {
  const { handoffId } = await params;
  const owned = await getOwnedHandoff(request, handoffId);

  if ('response' in owned) {
    return owned.response;
  }

  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  const agentName =
    (typeof body?.agentName === 'string' && body.agentName.trim()) || 'Agent';
  const claimed = await claimAgentHandoff({
    handoff: owned.handoff,
    agentName: agentName.slice(0, 80),
  });

  if (typeof claimed === 'string') {
    return NextResponse.json(
      {
        error:
          claimed === 'artifact-busy'
            ? 'An agent is already working on another handoff for this artifact.'
            : 'This handoff is no longer waiting for an agent.',
      },
      { status: 409 },
    );
  }

  // The previous handoff may have added a revision just before the claim.
  const artifact =
    (await findArtifactOutline(owned.artifact.id, {
      viewerUserId: owned.principal.userId,
    })) ?? owned.artifact;
  const [revision, threads] = await Promise.all([
    loadHtmlOrReject(
      getArtifactRevision(artifact.id, artifact.currentRevisionId),
    ),
    listReviewThreads(artifact.id),
  ]);

  if (revision instanceof Response) {
    await updateAgentHandoff({
      handoffId,
      status: 'failed',
      message: 'The artifact could not be read from storage.',
    });

    return revision;
  }

  const task =
    revision && buildHandoffTask(artifact, revision, claimed, threads);

  if (!task) {
    await updateAgentHandoff({
      handoffId,
      status: 'canceled',
      message: 'The comments were resolved before the agent started.',
    });

    return NextResponse.json(
      { error: 'The comments in this handoff are already resolved.' },
      { status: 409 },
    );
  }

  return NextResponse.json({ task });
}

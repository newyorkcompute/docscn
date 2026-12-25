import { NextResponse } from 'next/server';
import { createActorFromName, updateAgentHandoff } from '@docscn/db';
import { getOwnedHandoff } from '../../../../lib/handoffs';
import { notifyAboutHandoff } from '../../../../lib/notify';

const messageMaxLength = 500;

function isClosingStatus(
  value: unknown,
): value is 'done' | 'failed' | 'canceled' {
  return value === 'done' || value === 'failed' || value === 'canceled';
}

export async function PATCH(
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
  const status = body?.status;
  const message =
    typeof body?.message === 'string' && body.message.trim()
      ? body.message.trim().slice(0, messageMaxLength)
      : undefined;

  if (status === undefined ? !message : !isClosingStatus(status)) {
    return NextResponse.json(
      {
        error:
          'Send a progress message, or a status of done, failed, or canceled.',
      },
      { status: 400 },
    );
  }

  const handoff = await updateAgentHandoff({
    handoffId,
    status: isClosingStatus(status) ? status : undefined,
    message,
  });

  if (!handoff) {
    return NextResponse.json(
      { error: 'This handoff is not in progress.' },
      { status: 409 },
    );
  }

  if (
    owned.principal.kind === 'api-key' &&
    (status === 'done' || status === 'failed')
  ) {
    await notifyAboutHandoff({
      artifact: owned.artifact,
      handoff,
      type: status === 'done' ? 'handoff-done' : 'handoff-failed',
      actor: createActorFromName(handoff.agentName ?? 'Agent', 'agent'),
    });
  }

  return NextResponse.json({ handoff });
}

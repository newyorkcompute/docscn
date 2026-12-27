'use client';

import { useEffect, useState } from 'react';
import { Bot, LoaderCircle } from 'lucide-react';
import type { AgentHandoff } from '@docscn/sdk';
import { Badge, Button } from '@docscn/ui';
import { CopyCommandButton } from './copy-command-button';

const pollIntervalMs = 5000;

export function isActiveHandoff(handoff: AgentHandoff) {
  return handoff.status === 'queued' || handoff.status === 'working';
}

/**
 * Follows handoffs while an agent has some, and calls onFinished when one ends
 * so the page can load the new revision.
 */
export function useHandoffs(
  artifactId: string | undefined,
  initialHandoffs: AgentHandoff[],
  onFinished: () => void,
) {
  const [handoffs, setHandoffs] = useState(initialHandoffs);
  const activeIds = handoffs
    .filter(isActiveHandoff)
    .map((handoff) => handoff.id)
    .join();

  useEffect(() => setHandoffs(initialHandoffs), [initialHandoffs]);

  useEffect(() => {
    if (!artifactId || !activeIds) {
      return undefined;
    }

    let isCurrent = true;
    const interval = window.setInterval(async () => {
      if (document.visibilityState !== 'visible') {
        return;
      }

      const response = await fetch(
        `/api/artifacts/${artifactId}/handoffs`,
      ).catch(() => undefined);

      if (!response?.ok || !isCurrent) {
        return;
      }

      const payload = (await response.json()) as { handoffs: AgentHandoff[] };

      if (!isCurrent) {
        return;
      }

      setHandoffs(payload.handoffs);

      if (
        payload.handoffs.some(
          (handoff) =>
            !isActiveHandoff(handoff) &&
            activeIds.split(',').includes(handoff.id),
        )
      ) {
        onFinished();
      }
    }, pollIntervalMs);

    return () => {
      isCurrent = false;
      window.clearInterval(interval);
    };
  }, [activeIds, artifactId, onFinished]);

  return handoffs;
}

function describeThreads(handoff: AgentHandoff) {
  return handoff.threadIds.length === 1
    ? '1 comment'
    : `${handoff.threadIds.length} comments`;
}

export function HandoffBadge({ handoff }: { handoff?: AgentHandoff }) {
  switch (handoff?.status) {
    case 'queued':
      return <Badge tone="outline">Waiting for agent</Badge>;
    case 'working':
      return <Badge>{handoff.agentName ?? 'Agent'} is working</Badge>;
    case 'failed':
      return <Badge tone="warning">Agent failed</Badge>;
    default:
      return null;
  }
}

export function AgentHandoffPanel({
  handoffs,
  isBusy,
  sendableCount,
  onCancel,
  onSend,
}: {
  handoffs: AgentHandoff[];
  isBusy: boolean;
  /** Open threads that no agent has yet. */
  sendableCount: number;
  onCancel: (handoffId: string) => void;
  onSend: () => void;
}) {
  const [origin, setOrigin] = useState('');
  const activeHandoffs = handoffs.filter(isActiveHandoff);
  const latestHandoff = handoffs[0];
  const failedHandoff =
    latestHandoff?.status === 'failed' ? latestHandoff : undefined;
  const watchCommand = `docscn handoff watch --exec "claude -p" --host ${origin}`;

  useEffect(() => setOrigin(window.location.origin), []);

  if (!activeHandoffs.length && !failedHandoff && !sendableCount) {
    return null;
  }

  return (
    <div className="sticky bottom-0 -mx-5 mt-auto bg-mark p-5 text-mark-foreground">
      {activeHandoffs.map((handoff) => (
        <div
          className="mb-4 flex items-start justify-between gap-3 last:mb-0"
          key={handoff.id}
        >
          <div className="flex min-w-0 gap-2" role="status">
            {handoff.status === 'working' ? (
              <LoaderCircle className="mt-0.5 h-4 w-4 shrink-0 animate-spin" />
            ) : (
              <Bot className="mt-0.5 h-4 w-4 shrink-0 text-mark-foreground" />
            )}
            <div className="min-w-0">
              <p className="font-bold">
                {handoff.status === 'working'
                  ? `${handoff.agentName ?? 'Agent'} is working on ${describeThreads(handoff)}`
                  : `${describeThreads(handoff)} waiting for your agent`}
              </p>
              {handoff.message ? (
                <p className="mt-1 break-words text-mark-foreground">
                  {handoff.message}
                </p>
              ) : null}
            </div>
          </div>
          <Button
            className="h-8 px-2 underline underline-offset-4 hover:bg-transparent hover:text-mark-foreground"
            disabled={isBusy}
            size="sm"
            type="button"
            variant="ghost"
            onClick={() => onCancel(handoff.id)}
          >
            Cancel
          </Button>
        </div>
      ))}
      {activeHandoffs.some((handoff) => handoff.status === 'queued') ? (
        <div className="mb-4 text-mark-foreground last:mb-0">
          <p className="leading-6">
            Agents connected over MCP can pick this up. Or run this where your
            agent lives:
          </p>
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap bg-white px-2 py-2 font-mono text-xs text-[#141414]">
              {watchCommand}
            </code>
            <CopyCommandButton command={watchCommand} label="Copy" />
          </div>
        </div>
      ) : null}
      {failedHandoff ? (
        <p className="mb-4 break-words last:mb-0">
          <span className="font-medium">
            {failedHandoff.agentName ?? 'Your agent'} could not finish{' '}
            {describeThreads(failedHandoff)}.
          </span>{' '}
          <span className="text-mark-foreground">{failedHandoff.message}</span>
        </p>
      ) : null}
      {sendableCount ? (
        <Button
          className="h-11 w-full bg-[#141414] text-white hover:bg-[#141414]/85"
          disabled={isBusy}
          type="button"
          onClick={onSend}
        >
          <Bot className="h-4 w-4" />
          Send {sendableCount} {sendableCount === 1 ? 'comment' : 'comments'} to
          agent
        </Button>
      ) : null}
    </div>
  );
}

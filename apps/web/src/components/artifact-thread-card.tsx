'use client';

import { memo } from 'react';
import {
  Bot,
  CheckCircle2,
  Copy,
  MessageSquareText,
  MoreVertical,
  MousePointer2,
} from 'lucide-react';
import type {
  AgentHandoff,
  ReviewAnchor,
  ReviewThread,
  ReviewThreadStatus,
} from '@docscn/sdk';
import { Badge, Button, cn } from '@docscn/ui';
import { HandoffBadge } from './agent-handoff';
import { MentionText, MentionTextarea } from './mention-textarea';

export function getAnchorSummary(anchor?: ReviewAnchor) {
  if (!anchor) {
    return undefined;
  }

  if (anchor.kind === 'text' && anchor.quote) {
    return `"${anchor.quote.slice(0, 120)}${anchor.quote.length > 120 ? '...' : ''}"`;
  }

  if (anchor.kind === 'element') {
    return anchor.elementLabel || anchor.selector || anchor.label;
  }

  return anchor.label;
}

function getInitials(name?: string) {
  return (
    name
      ?.split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || 'A'
  );
}

function formatCommentTime(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

const statusBadges: Record<
  ReviewThreadStatus,
  { label: string; tone: 'mark' | 'muted' | 'outline' }
> = {
  open: { label: 'Open', tone: 'outline' },
  'needs-revision': { label: 'Needs a change', tone: 'outline' },
  resolved: { label: 'Resolved', tone: 'muted' },
};

export function ThreadStatusBadge({ status }: { status: ReviewThreadStatus }) {
  const { label, tone } = statusBadges[status];

  return <Badge tone={tone}>{label}</Badge>;
}

export function ToolbarTip({
  align = 'center',
  children,
  label,
  side = 'top',
}: {
  align?: 'center' | 'right';
  children: React.ReactNode;
  label: string;
  /** `bottom` is for the workspace header, which moves down on small screens. */
  side?: 'top' | 'bottom';
}) {
  return (
    <div className="group relative flex">
      {children}
      <span
        className={cn(
          'pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap bg-[#141414] px-2.5 py-1 text-xs font-medium text-white opacity-0 group-hover:opacity-100 group-focus-within:opacity-100',
          side === 'bottom' && 'lg:bottom-auto lg:top-full lg:mb-0 lg:mt-1',
          align === 'right' ? 'right-0' : 'left-1/2 -translate-x-1/2',
        )}
      >
        {label}
      </span>
    </div>
  );
}

export interface ThreadCardActions {
  addComment: (threadId: string) => Promise<void>;
  copyThreadLink: (threadId: string) => Promise<void>;
  highlightThreadOnArtifact: (thread: ReviewThread, index: number) => void;
  sendToAgent: (threadIds: string[]) => Promise<void>;
  setDraft: (threadId: string, value: string) => void;
  setMenuOpen: (threadId: string, isOpen: boolean) => void;
  updateThreadStatus: (
    threadId: string,
    status: ReviewThreadStatus,
  ) => Promise<void>;
}

/**
 * The workspace renders again on every key press and scroll step. Memoizing
 * keeps the other cards out of that, so pass props that only change with the
 * card's own content.
 */
export const ArtifactThreadCard = memo(function ArtifactThreadCard({
  actions,
  canComment,
  canSendToAgent,
  draft,
  handoff,
  index,
  isActive,
  isLinkCopied,
  isMenuOpen,
  mentionNames,
  pendingAction,
  replyPlaceholder,
  thread,
}: {
  /** Must keep its identity between renders. */
  actions: ThreadCardActions;
  canComment: boolean;
  canSendToAgent: boolean;
  draft: string;
  handoff?: AgentHandoff;
  index: number;
  isActive: boolean;
  isLinkCopied: boolean;
  isMenuOpen: boolean;
  mentionNames: string[];
  pendingAction?: string;
  replyPlaceholder: string;
  thread: ReviewThread;
}) {
  const firstComment = thread.comments[0];

  return (
    <div
      className={cn(
        'py-5',
        isActive && '-mx-3 bg-secondary px-3',
        thread.status === 'resolved' && 'opacity-70',
      )}
      id={`thread-${thread.id}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="marked grid h-7 w-7 place-items-center text-sm font-extrabold">
              {index + 1}
            </span>
            <ThreadStatusBadge status={thread.status} />
            {thread.status === 'resolved' ? null : (
              <HandoffBadge handoff={handoff} />
            )}
          </div>
          <h3 className="mt-3 font-bold leading-6">{thread.title}</h3>
        </div>
        <div className="relative flex items-center gap-1">
          <ToolbarTip
            align="right"
            label={
              thread.status === 'resolved'
                ? 'Reopen this thread'
                : 'Mark this thread resolved'
            }
          >
            <input
              aria-label={
                thread.status === 'resolved'
                  ? 'Reopen thread'
                  : 'Resolve thread'
              }
              checked={thread.status === 'resolved'}
              className="h-4 w-4 border-border accent-primary"
              disabled={
                pendingAction === `status-${thread.id}-resolved` ||
                pendingAction === `status-${thread.id}-open`
              }
              type="checkbox"
              onChange={(event) =>
                actions.updateThreadStatus(
                  thread.id,
                  event.currentTarget.checked ? 'resolved' : 'open',
                )
              }
            />
          </ToolbarTip>
          <ToolbarTip align="right" label="More comment actions">
            <button
              aria-expanded={isMenuOpen}
              aria-label="More comment actions"
              className="p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
              type="button"
              onClick={() => actions.setMenuOpen(thread.id, !isMenuOpen)}
            >
              <MoreVertical className="h-4 w-4" />
            </button>
          </ToolbarTip>
          {isMenuOpen ? (
            <div className="app-popover absolute right-6 top-12 z-10 w-56 overflow-hidden p-1 text-sm text-popover-foreground">
              <button
                className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-secondary"
                type="button"
                onClick={() => actions.highlightThreadOnArtifact(thread, index)}
              >
                <MousePointer2 className="h-4 w-4 text-muted-foreground" />
                Highlight on artifact
              </button>
              {canSendToAgent ? (
                <button
                  className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-secondary"
                  disabled={pendingAction === 'handoff'}
                  type="button"
                  onClick={async () => {
                    actions.setMenuOpen(thread.id, false);
                    await actions.sendToAgent([thread.id]);
                  }}
                >
                  <Bot className="h-4 w-4 text-muted-foreground" />
                  Send to agent
                </button>
              ) : null}
              {thread.status !== 'resolved' ? (
                <button
                  className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-secondary"
                  disabled={pendingAction === `status-${thread.id}-resolved`}
                  type="button"
                  onClick={async () => {
                    actions.setMenuOpen(thread.id, false);
                    await actions.updateThreadStatus(thread.id, 'resolved');
                  }}
                >
                  <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
                  Mark resolved
                </button>
              ) : (
                <button
                  className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-secondary"
                  disabled={pendingAction === `status-${thread.id}-open`}
                  type="button"
                  onClick={async () => {
                    actions.setMenuOpen(thread.id, false);
                    await actions.updateThreadStatus(thread.id, 'open');
                  }}
                >
                  <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
                  Re-open
                </button>
              )}
              {thread.status !== 'needs-revision' ? (
                <button
                  className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-secondary"
                  disabled={
                    pendingAction === `status-${thread.id}-needs-revision`
                  }
                  type="button"
                  onClick={async () => {
                    actions.setMenuOpen(thread.id, false);
                    await actions.updateThreadStatus(
                      thread.id,
                      'needs-revision',
                    );
                  }}
                >
                  <MessageSquareText className="h-4 w-4 text-muted-foreground" />
                  Needs revision
                </button>
              ) : null}
              <button
                className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-secondary"
                type="button"
                onClick={async () => {
                  actions.setMenuOpen(thread.id, false);
                  await actions.copyThreadLink(thread.id);
                }}
              >
                <Copy className="h-4 w-4 text-muted-foreground" />
                {isLinkCopied ? 'Copied link' : 'Get link to this comment'}
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {thread.anchor ? (
        <p className="mt-0.5 leading-6">{getAnchorSummary(thread.anchor)}</p>
      ) : null}
      {thread.requestedChange ? (
        <p className="mt-2 text-sm leading-6">{thread.requestedChange}</p>
      ) : null}

      <div className="mt-4 space-y-4">
        {thread.comments.map((comment) => (
          <div className="flex gap-3" key={comment.id}>
            <span className="grid h-8 w-8 shrink-0 place-items-center bg-foreground text-xs font-bold text-background">
              {getInitials(comment.author.name)}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <p className="font-semibold">{comment.author.name}</p>
                <span className="text-xs text-muted-foreground">
                  {formatCommentTime(comment.createdAt)}
                </span>
              </div>
              <p className="mt-0.5 leading-6">
                <MentionText names={mentionNames} text={comment.body} />
              </p>
            </div>
          </div>
        ))}
        {!firstComment ? (
          <p className="text-sm text-muted-foreground">
            No comments in this thread yet.
          </p>
        ) : null}
      </div>

      <div className="mt-4 flex items-end gap-2 border border-input bg-background py-1.5 pl-3 pr-1.5 focus-within:border-foreground">
        <MentionTextarea
          className="min-h-8 w-full resize-none bg-transparent py-1 text-sm outline-none placeholder:text-muted-foreground"
          disabled={!canComment}
          placeholder={replyPlaceholder}
          names={mentionNames}
          value={draft}
          wrapperClassName="flex-1"
          onValueChange={(value) => actions.setDraft(thread.id, value)}
        />
        <Button
          className="h-8 px-3 text-xs"
          disabled={
            !canComment ||
            !draft.trim() ||
            pendingAction === `comment-${thread.id}`
          }
          size="sm"
          type="button"
          variant="outline"
          onClick={() => actions.addComment(thread.id)}
        >
          {pendingAction === `comment-${thread.id}` ? 'Adding...' : 'Reply'}
        </Button>
      </div>
    </div>
  );
});

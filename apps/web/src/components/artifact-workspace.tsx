'use client';

import {
  FormEvent,
  MouseEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bot,
  Clock3,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  GitCommitHorizontal,
  MessageCircle,
  MousePointer2,
  MessageSquareText,
  MoreVertical,
  Settings2,
  Share2,
  Type,
  X,
} from 'lucide-react';
import type {
  AgentHandoff,
  ArtifactAccessRole,
  ArtifactOutline,
  ArtifactRevision,
  ArtifactRevisionOutline,
  ArtifactShare,
  ReviewAnchor,
  ReviewThread,
  ReviewThreadStatus,
} from '@docscn/sdk';
import {
  agentMentionName,
  buildAgentFeedbackContext,
  formatAgentFeedbackJson,
  formatAgentFeedbackPrompt,
} from '@docscn/sdk';
import { Badge, Button, Card, Eyebrow, Shell, cn } from '@docscn/ui';
import {
  AgentHandoffPanel,
  HandoffBadge,
  isActiveHandoff,
  useHandoffs,
} from './agent-handoff';
import {
  ArtifactFrame,
  type ArtifactAnnotationEvent,
  type ArtifactFocusAnchor,
  type ArtifactAnnotationMode,
  type ArtifactViewportState,
} from './artifact-frame';
import { ArtifactSettingsDialog } from './artifact-settings-dialog';
import { MentionText, MentionTextarea } from './mention-textarea';
import { ShareDialog } from './share-dialog';
import { ThemeToggle } from './theme-toggle';

interface PendingAnchor extends ReviewAnchor {
  kind: NonNullable<ReviewAnchor['kind']>;
  x: number;
  y: number;
}

function getAnchorPoint(thread: ReviewThread, index: number) {
  if (
    typeof thread.anchor?.x === 'number' &&
    typeof thread.anchor?.y === 'number'
  ) {
    return {
      x: Math.min(Math.max(thread.anchor.x, 0), 100),
      y: Math.min(Math.max(thread.anchor.y, 0), 100),
    };
  }

  return {
    x: 68 + (index % 3) * 8,
    y: 18 + (index % 6) * 11,
  };
}

function getViewportPoint(
  point: { x: number; y: number },
  viewport?: ArtifactViewportState,
) {
  if (!viewport) {
    return {
      x: Math.min(Math.max(point.x, 6), 94),
      y: Math.min(Math.max(point.y, 8), 92),
    };
  }

  return {
    x:
      (((point.x / 100) * viewport.scrollWidth - viewport.scrollX) /
        Math.max(viewport.viewportWidth, 1)) *
      100,
    y:
      (((point.y / 100) * viewport.scrollHeight - viewport.scrollY) /
        Math.max(viewport.viewportHeight, 1)) *
      100,
  };
}

function getDocumentPoint(
  point: { x: number; y: number },
  viewport?: ArtifactViewportState,
) {
  if (!viewport) {
    return point;
  }

  return {
    x:
      (((point.x / 100) * viewport.viewportWidth + viewport.scrollX) /
        Math.max(viewport.scrollWidth, 1)) *
      100,
    y:
      (((point.y / 100) * viewport.viewportHeight + viewport.scrollY) /
        Math.max(viewport.scrollHeight, 1)) *
      100,
  };
}

function clampPercent(value: number) {
  return Math.min(Math.max(value, 0), 100);
}

function getPinPosition(
  thread: ReviewThread,
  index: number,
  viewport?: ArtifactViewportState,
) {
  const point = getViewportPoint(getAnchorPoint(thread, index), viewport);

  return {
    left: `${point.x}%`,
    top: `${point.y}%`,
  };
}

function isAnchorVisible(
  thread: ReviewThread,
  index: number,
  viewport?: ArtifactViewportState,
) {
  const point = getViewportPoint(getAnchorPoint(thread, index), viewport);

  return point.x >= -5 && point.x <= 105 && point.y >= -5 && point.y <= 105;
}

function getPopoverPoint(
  thread: ReviewThread,
  index: number,
  viewport?: ArtifactViewportState,
) {
  const point = getViewportPoint(getAnchorPoint(thread, index), viewport);

  return {
    x: Math.min(Math.max(point.x, 4), 96),
    y: Math.min(Math.max(point.y, 6), 94),
  };
}

function getAnchorSummary(anchor?: ReviewAnchor) {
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

function ToolbarTip({
  align = 'center',
  children,
  label,
}: {
  align?: 'center' | 'right';
  children: React.ReactNode;
  label: string;
}) {
  return (
    <div className="group relative flex">
      {children}
      <span
        className={cn(
          'pointer-events-none absolute bottom-full mb-2 whitespace-nowrap rounded-full border border-white/10 bg-neutral-950 px-2.5 py-1 text-xs text-white opacity-0 shadow-lg shadow-black/20 transition group-hover:opacity-100 group-focus-within:opacity-100',
          align === 'right' ? 'right-0' : 'left-1/2 -translate-x-1/2',
        )}
      >
        {label}
      </span>
    </div>
  );
}

export function ArtifactWorkspace({
  artifact: initialArtifact,
  canComment,
  canRevise,
  accessRole,
  handoffs: initialHandoffs,
  isAuthenticated,
  mentionNames: peopleNames,
  shares,
  threads,
  artifactId,
  currentHtml,
}: {
  artifact?: ArtifactOutline;
  canComment: boolean;
  canRevise: boolean;
  accessRole?: ArtifactAccessRole;
  handoffs: AgentHandoff[];
  isAuthenticated: boolean;
  /** People the viewer can mention in comments. */
  mentionNames: string[];
  shares: ArtifactShare[];
  threads: ReviewThread[];
  artifactId: string;
  currentHtml: string;
}) {
  const router = useRouter();
  const [selectedRevisionId, setSelectedRevisionId] = useState(
    initialArtifact?.currentRevisionId,
  );
  const [earlierHtml, setEarlierHtml] = useState<Record<string, string>>({});
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewBody, setReviewBody] = useState('');
  const [requestedChange, setRequestedChange] = useState('');
  const [anchorLabel, setAnchorLabel] = useState('');
  const reviewAuthor = 'Sid';
  const reviewStatus: ReviewThreadStatus = 'needs-revision';
  const [activeDrawerView, setActiveDrawerView] = useState<
    'review' | 'revisions'
  >('review');
  const [reviewThreadFilter, setReviewThreadFilter] = useState<
    'remaining' | 'resolved'
  >('remaining');
  const [commentBodies, setCommentBodies] = useState<Record<string, string>>(
    {},
  );
  const [pendingAction, setPendingAction] = useState<string | undefined>();
  const [actionError, setActionError] = useState<string | undefined>();
  const [copiedBundle, setCopiedBundle] = useState<string | undefined>();
  const [activeThreadId, setActiveThreadId] = useState<string | undefined>();
  const [activeThreadMenuId, setActiveThreadMenuId] = useState<
    string | undefined
  >();
  const [activeThreadPopoverId, setActiveThreadPopoverId] = useState<
    string | undefined
  >();
  const [annotationMode, setAnnotationMode] =
    useState<ArtifactAnnotationMode>('idle');
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [showCommentPins, setShowCommentPins] = useState(true);
  const [viewportRequestId, setViewportRequestId] = useState(0);
  const [artifactViewport, setArtifactViewport] =
    useState<ArtifactViewportState>();
  const [focusedArtifactAnchor, setFocusedArtifactAnchor] =
    useState<ArtifactFocusAnchor>();
  const [highlightedAnchor, setHighlightedAnchor] = useState<
    ReviewAnchor | undefined
  >();

  useEffect(() => {
    setViewportRequestId((n) => n + 1);
  }, [isReviewOpen]);
  const [pendingAnchor, setPendingAnchor] = useState<
    PendingAnchor | undefined
  >();

  const artifact = initialArtifact;

  useEffect(() => {
    setSelectedRevisionId(initialArtifact?.currentRevisionId);
  }, [initialArtifact?.currentRevisionId]);

  const selectedRevision = useMemo<ArtifactRevisionOutline | undefined>(
    () =>
      artifact?.revisions.find(
        (revision) => revision.id === selectedRevisionId,
      ) ?? artifact?.revisions[0],
    [artifact, selectedRevisionId],
  );

  const selectedHtml =
    selectedRevision && selectedRevision.id !== artifact?.currentRevisionId
      ? earlierHtml[selectedRevision.id]
      : currentHtml;

  const annotationBridgeId = useMemo(
    () => `${artifactId}:${selectedRevision?.id ?? 'pending'}`,
    [artifactId, selectedRevision?.id],
  );

  const openThreads = useMemo(
    () => threads.filter((thread) => thread.status !== 'resolved'),
    [threads],
  );
  const resolvedThreads = useMemo(
    () => threads.filter((thread) => thread.status === 'resolved'),
    [threads],
  );
  const visibleThreadEntries = useMemo(
    () =>
      threads
        .map((thread, index) => ({ index, thread }))
        .filter(({ thread }) =>
          reviewThreadFilter === 'resolved'
            ? thread.status === 'resolved'
            : thread.status !== 'resolved',
        ),
    [reviewThreadFilter, threads],
  );

  const refreshPage = useCallback(() => router.refresh(), [router]);
  const handoffs = useHandoffs(artifact?.id, initialHandoffs, refreshPage);
  // Newest first, so the first match is the latest state of a thread.
  const getThreadHandoff = (threadId: string) =>
    handoffs.find((handoff) => handoff.threadIds.includes(threadId));
  const sendableThreads = openThreads.filter(
    (thread) =>
      !handoffs.some(
        (handoff) =>
          isActiveHandoff(handoff) && handoff.threadIds.includes(thread.id),
      ),
  );
  // Only the owner's mention reaches the agent, so only they get it suggested.
  const mentionNames = useMemo(
    () => (canRevise ? [agentMentionName, ...peopleNames] : peopleNames),
    [canRevise, peopleNames],
  );

  const feedbackBundle = useMemo(() => {
    if (!artifact || !selectedRevision) {
      return undefined;
    }

    return buildAgentFeedbackContext(artifact, selectedRevision.id, threads);
  }, [artifact, selectedRevision, threads]);

  const feedbackJson = feedbackBundle
    ? formatAgentFeedbackJson(feedbackBundle)
    : '';

  const feedbackPrompt = feedbackBundle
    ? formatAgentFeedbackPrompt(feedbackBundle)
    : '';
  const isPrivateViewer =
    accessRole === 'viewer' && artifact?.metadata.visibility === 'private';
  const lockedCommentTitle = isPrivateViewer
    ? 'You have view-only access.'
    : isAuthenticated
      ? 'Starter demos are view-only.'
      : 'Sign in to comment and collaborate.';
  const lockedCommentDescription = isPrivateViewer
    ? 'Ask the owner for commenter access to leave review threads and replies.'
    : isAuthenticated
      ? 'Publish your own artifact to attach review threads and revisions.'
      : 'Anonymous artifacts are easy to share. Login unlocks comments, revision workflows, private sharing, and future analytics.';
  const lockedReplyPlaceholder = isPrivateViewer
    ? 'View-only access'
    : 'Sign in to reply';

  async function selectRevision(revision: ArtifactRevisionOutline) {
    setActionError(undefined);
    setSelectedRevisionId(revision.id);

    if (
      !artifact ||
      revision.id === artifact.currentRevisionId ||
      earlierHtml[revision.id] !== undefined
    ) {
      return;
    }

    try {
      const response = await fetch(
        `/api/artifacts/${artifact.id}/revisions/${revision.id}`,
      );

      if (!response.ok) {
        throw new Error('Could not load revision.');
      }

      const result = (await response.json()) as { revision: ArtifactRevision };
      setEarlierHtml((current) => ({
        ...current,
        [revision.id]: result.revision.html,
      }));
    } catch {
      setActionError(`Could not load v${revision.version}. Try again.`);
      setSelectedRevisionId((current) =>
        current === revision.id ? artifact.currentRevisionId : current,
      );
    }
  }

  async function copyFeedback(value: string, label: string) {
    await navigator.clipboard.writeText(value);
    setCopiedBundle(label);
    window.setTimeout(() => setCopiedBundle(undefined), 1600);
  }

  async function copyThreadLink(threadId: string) {
    const url = `${window.location.origin}${window.location.pathname}#thread-${threadId}`;

    await navigator.clipboard.writeText(url);
    setCopiedBundle(`thread-${threadId}`);
    window.setTimeout(() => setCopiedBundle(undefined), 1600);
  }

  const activeThreadPopover = useMemo(
    () => threads.find((thread) => thread.id === activeThreadPopoverId),
    [activeThreadPopoverId, threads],
  );

  const activeThreadPopoverIndex = useMemo(
    () => threads.findIndex((thread) => thread.id === activeThreadPopoverId),
    [activeThreadPopoverId, threads],
  );

  function selectThreadInDrawer(threadId: string) {
    const thread = threads.find((t) => t.id === threadId);
    if (thread) {
      setReviewThreadFilter(
        thread.status === 'resolved' ? 'resolved' : 'remaining',
      );
    }
    setActiveDrawerView('review');
    setActiveThreadId(threadId);
    setActiveThreadMenuId(undefined);
    setActiveThreadPopoverId(undefined);
    setIsReviewOpen(true);
    window.setTimeout(() => {
      document
        .getElementById(`thread-${threadId}`)
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 0);
  }

  useEffect(() => {
    function openLinkedThread() {
      const threadId = window.location.hash.match(/^#thread-(.+)$/)?.[1];

      if (!threadId || !threads.some((thread) => thread.id === threadId)) {
        return;
      }

      selectThreadInDrawer(threadId);

      if (isAuthenticated) {
        void fetch('/api/notifications/read', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ threadId }),
        }).catch(() => undefined);
      }
    }

    openLinkedThread();
    window.addEventListener('hashchange', openLinkedThread);

    return () => window.removeEventListener('hashchange', openLinkedThread);
    // Only when the page opens or the link changes, not on every refresh.
  }, []);

  function showReviewUnlock() {
    setActionError(undefined);
    setPendingAnchor(undefined);
    setAnnotationMode('idle');
    setActiveThreadPopoverId(undefined);
    setActiveDrawerView('review');
    setIsReviewOpen(true);
  }

  function openThreadPopover(threadId: string) {
    if (isReviewOpen) {
      selectThreadInDrawer(threadId);
      setPendingAnchor(undefined);
      setAnnotationMode('idle');
      return;
    }

    setActiveThreadId(threadId);
    setActiveThreadMenuId(undefined);
    setActiveThreadPopoverId(threadId);
    setPendingAnchor(undefined);
    setAnnotationMode('idle');
    setIsReviewOpen(false);
  }

  function highlightThreadOnArtifact(thread: ReviewThread, index: number) {
    const point = getAnchorPoint(thread, index);

    setShowCommentPins(true);
    setActiveThreadId(thread.id);
    setActiveThreadMenuId(undefined);
    setIsReviewOpen(false);
    setActiveThreadPopoverId(thread.id);
    setFocusedArtifactAnchor({
      ...point,
      requestId: Date.now(),
    });
  }

  function placeCommentAnchor(event: MouseEvent<HTMLButtonElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const viewportPoint = {
      x: ((event.clientX - rect.left) / rect.width) * 100,
      y: ((event.clientY - rect.top) / rect.height) * 100,
    };
    const documentPoint = getDocumentPoint(viewportPoint, artifactViewport);
    const label = `Pin ${threads.length + 1}`;

    setPendingAnchor({
      kind: 'point',
      label,
      x: clampPercent(documentPoint.x),
      y: clampPercent(documentPoint.y),
    });
    setAnchorLabel(label);
    setActiveDrawerView('review');
    setIsReviewOpen(false);
    setActiveThreadPopoverId(undefined);
    setAnnotationMode('idle');
    setShowCommentPins(true);
  }

  function handleArtifactAnnotation(annotation: ArtifactAnnotationEvent) {
    const label =
      annotation.kind === 'text' && annotation.quote
        ? `Text: "${annotation.quote.slice(0, 48)}${
            annotation.quote.length > 48 ? '...' : ''
          }"`
        : annotation.label || `Element ${threads.length + 1}`;

    setPendingAnchor({
      kind: annotation.kind,
      label,
      x: annotation.x,
      y: annotation.y,
      selector: annotation.selector,
      quote: annotation.quote,
      elementLabel: annotation.elementLabel,
      rect: annotation.rect,
    });
    setAnchorLabel(label);
    setReviewTitle(
      annotation.kind === 'text' ? 'Text comment' : 'Element comment',
    );
    setReviewBody('');
    setRequestedChange('');
    setActiveDrawerView('review');
    setIsReviewOpen(false);
    setActiveThreadPopoverId(undefined);
    setAnnotationMode('idle');
    setShowCommentPins(true);
  }

  async function refreshAfterAction() {
    router.refresh();
  }

  function cancelPendingComment() {
    setPendingAnchor(undefined);
    setReviewBody('');
    setReviewTitle('');
    setRequestedChange('');
    setAnchorLabel('');
    setActionError(undefined);
    setAnnotationMode('idle');
  }

  async function createThread(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = reviewBody.trim();
    const title =
      reviewTitle.trim() ||
      pendingAnchor?.label ||
      anchorLabel.trim() ||
      'Pinned comment';
    const isPinComposer = event.currentTarget.dataset['source'] === 'pin';

    if (!artifact || !selectedRevision || !body) {
      return;
    }

    if (!canComment) {
      showReviewUnlock();
      return;
    }

    setPendingAction('thread');
    setActionError(undefined);

    try {
      const response = await fetch(`/api/artifacts/${artifact.id}/threads`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          revisionId: selectedRevision.id,
          title,
          body,
          authorName: reviewAuthor,
          status: reviewStatus,
          requestedChange: requestedChange.trim(),
          anchor: pendingAnchor,
          anchorLabel: pendingAnchor?.label ?? anchorLabel,
          anchorKind: pendingAnchor?.kind,
          anchorSelector: pendingAnchor?.selector,
          anchorQuote: pendingAnchor?.quote,
          anchorElementLabel: pendingAnchor?.elementLabel,
          anchorRect: pendingAnchor?.rect,
          anchorX: pendingAnchor?.x,
          anchorY: pendingAnchor?.y,
        }),
      });

      if (!response.ok) {
        throw new Error('Could not create review thread.');
      }

      setReviewTitle('');
      setReviewBody('');
      setRequestedChange('');
      setAnchorLabel('');
      setPendingAnchor(undefined);
      setIsReviewOpen(isPinComposer ? false : isReviewOpen);
      await refreshAfterAction();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Review action failed.',
      );
    } finally {
      setPendingAction(undefined);
    }
  }

  async function addComment(threadId: string) {
    const body = commentBodies[threadId]?.trim();
    if (!body) {
      return;
    }

    if (!canComment) {
      showReviewUnlock();
      return;
    }

    setPendingAction(`comment-${threadId}`);
    setActionError(undefined);

    try {
      const response = await fetch(`/api/review-threads/${threadId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          body,
          authorName: reviewAuthor,
          role: 'human',
        }),
      });

      if (!response.ok) {
        throw new Error('Could not add comment.');
      }

      setCommentBodies((current) => ({ ...current, [threadId]: '' }));
      await refreshAfterAction();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Comment failed.',
      );
    } finally {
      setPendingAction(undefined);
    }
  }

  async function updateThreadStatus(
    threadId: string,
    status: ReviewThreadStatus,
  ) {
    if (!canRevise) {
      setActionError('Only the artifact owner can update review status.');
      return;
    }

    setPendingAction(`status-${threadId}-${status}`);
    setActionError(undefined);

    try {
      const response = await fetch(`/api/review-threads/${threadId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });

      if (!response.ok) {
        throw new Error('Could not update thread status.');
      }

      await refreshAfterAction();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Thread status update failed.',
      );
    } finally {
      setPendingAction(undefined);
    }
  }

  async function runHandoffAction(url: string, method: string, body: object) {
    setPendingAction('handoff');
    setActionError(undefined);

    try {
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(payload?.error ?? 'Could not reach the server.');
      }
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Agent handoff failed.',
      );
    } finally {
      setPendingAction(undefined);
      router.refresh();
    }
  }

  function sendToAgent(threadIds: string[]) {
    return runHandoffAction(`/api/artifacts/${artifact?.id}/handoffs`, 'POST', {
      threadIds,
    });
  }

  function cancelHandoff(handoffId: string) {
    return runHandoffAction(`/api/handoffs/${handoffId}`, 'PATCH', {
      status: 'canceled',
    });
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') {
        return;
      }

      if (isShareOpen) {
        return;
      }

      if (activeThreadMenuId) {
        event.preventDefault();
        setActiveThreadMenuId(undefined);
        return;
      }

      if (pendingAnchor) {
        event.preventDefault();
        setPendingAnchor(undefined);
        setReviewBody('');
        setReviewTitle('');
        setRequestedChange('');
        setAnchorLabel('');
        setActionError(undefined);
        setAnnotationMode('idle');
        return;
      }

      if (annotationMode !== 'idle') {
        event.preventDefault();
        setAnnotationMode('idle');
        return;
      }

      if (activeThreadPopoverId) {
        event.preventDefault();
        setActiveThreadPopoverId(undefined);
        return;
      }

      if (isReviewOpen) {
        event.preventDefault();
        setIsReviewOpen(false);
      }
    }

    window.addEventListener('keydown', onKeyDown);

    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeThreadMenuId,
    activeThreadPopoverId,
    annotationMode,
    isReviewOpen,
    isShareOpen,
    pendingAnchor,
  ]);

  if (!artifact || !selectedRevision) {
    return (
      <Shell className="py-20">
        <Card className="mx-auto max-w-2xl p-8 text-center">
          <Eyebrow>artifact missing</Eyebrow>
          <h1 className="mt-3 text-3xl font-semibold">No artifact found</h1>
          <p className="mt-3 text-muted-foreground">
            This can happen if a local mock artifact was published in another
            browser or the URL was typed manually.
          </p>
          <Button asChild className="mt-6">
            <Link href="/publish">Publish a new artifact</Link>
          </Button>
        </Card>
      </Shell>
    );
  }

  const sidebarWidthClass = 'md:right-[420px]';
  const artifactSurfaceClass = cn(
    'fixed inset-y-0 left-0 right-0 overflow-hidden transition-[right] duration-200',
    isReviewOpen && sidebarWidthClass,
  );
  const toolbarPositionClass = cn(
    'fixed bottom-4 z-40 transition-[right] duration-200',
    isReviewOpen ? 'right-4 md:right-[436px]' : 'right-4',
  );
  const activeThreadPopoverPoint =
    activeThreadPopover && activeThreadPopoverIndex >= 0
      ? getPopoverPoint(
          activeThreadPopover,
          activeThreadPopoverIndex,
          artifactViewport,
        )
      : undefined;
  const activeThreadPopoverVisible = Boolean(
    activeThreadPopover &&
    activeThreadPopoverIndex >= 0 &&
    isAnchorVisible(
      activeThreadPopover,
      activeThreadPopoverIndex,
      artifactViewport,
    ),
  );
  const pendingViewportPoint = pendingAnchor
    ? getViewportPoint(pendingAnchor, artifactViewport)
    : undefined;
  const pendingPopoverPoint = pendingViewportPoint
    ? {
        x: Math.min(Math.max(pendingViewportPoint.x, 4), 96),
        y: Math.min(Math.max(pendingViewportPoint.y, 6), 94),
      }
    : undefined;

  return (
    <div
      className="relative min-h-screen overflow-hidden"
      style={{ background: 'var(--app-field)' }}
    >
      <div className={artifactSurfaceClass}>
        {selectedHtml === undefined ? (
          <p
            className="grid h-full place-items-center text-sm text-muted-foreground"
            role="status"
          >
            Loading v{selectedRevision.version}...
          </p>
        ) : (
          <ArtifactFrame
            annotationBridgeId={annotationBridgeId}
            annotationMode={annotationMode}
            className="h-full rounded-none border-0 shadow-none"
            html={selectedHtml}
            iframeClassName="h-screen min-h-screen"
            showChrome={false}
            title={artifact.metadata.title}
            focusAnchor={focusedArtifactAnchor}
            highlightedAnchor={highlightedAnchor}
            viewportRequestId={viewportRequestId}
            onAnnotation={handleArtifactAnnotation}
            onAnnotationCancel={() => setAnnotationMode('idle')}
            onViewportChange={setArtifactViewport}
          />
        )}
      </div>

      <div
        className={cn(
          toolbarPositionClass,
          'flex items-center gap-1 rounded-full border border-white/10 bg-neutral-950/90 p-1 text-white shadow-2xl shadow-black/20 backdrop-blur-xl',
        )}
      >
        <ToolbarTip label="Point comment">
          <Button
            aria-label="Place a point comment"
            className={cn(
              'h-9 rounded-full px-3 text-white hover:bg-white/10 hover:text-white',
              annotationMode === 'point' && 'bg-white/15',
            )}
            size="sm"
            type="button"
            variant="ghost"
            onClick={() => {
              if (!canComment) {
                showReviewUnlock();
                return;
              }

              setPendingAnchor(undefined);
              setActiveThreadPopoverId(undefined);
              setActionError(undefined);
              setActiveDrawerView('review');
              setIsReviewOpen(false);
              setShowCommentPins(true);
              setAnnotationMode((current) =>
                current === 'point' ? 'idle' : 'point',
              );
            }}
          >
            <MessageCircle className="h-[18px] w-[18px]" />
          </Button>
        </ToolbarTip>
        <ToolbarTip label="Text annotation">
          <Button
            aria-label="Annotate selected text"
            className={cn(
              'h-9 rounded-full px-3 text-white hover:bg-white/10 hover:text-white',
              annotationMode === 'text' && 'bg-white/15',
            )}
            size="sm"
            type="button"
            variant="ghost"
            onClick={() => {
              if (!canComment) {
                showReviewUnlock();
                return;
              }

              setPendingAnchor(undefined);
              setActiveThreadPopoverId(undefined);
              setActionError(undefined);
              setIsReviewOpen(false);
              setShowCommentPins(true);
              setAnnotationMode((current) =>
                current === 'text' ? 'idle' : 'text',
              );
            }}
          >
            <Type className="h-[18px] w-[18px]" />
          </Button>
        </ToolbarTip>
        <ToolbarTip label="Element annotation">
          <Button
            aria-label="Annotate an element"
            className={cn(
              'h-9 rounded-full px-3 text-white hover:bg-white/10 hover:text-white',
              annotationMode === 'element' && 'bg-white/15',
            )}
            size="sm"
            type="button"
            variant="ghost"
            onClick={() => {
              if (!canComment) {
                showReviewUnlock();
                return;
              }

              setPendingAnchor(undefined);
              setActiveThreadPopoverId(undefined);
              setActionError(undefined);
              setIsReviewOpen(false);
              setShowCommentPins(true);
              setAnnotationMode((current) =>
                current === 'element' ? 'idle' : 'element',
              );
            }}
          >
            <MousePointer2 className="h-[18px] w-[18px]" />
          </Button>
        </ToolbarTip>
        <div className="mx-1 h-6 w-px bg-white/15" />
        <ToolbarTip
          label={showCommentPins ? 'Hide comment pins' : 'Show comment pins'}
        >
          <Button
            aria-label={
              showCommentPins ? 'Hide comment pins' : 'Show comment pins'
            }
            className={cn(
              'h-9 rounded-full px-3 text-white hover:bg-white/10 hover:text-white',
              !showCommentPins && 'bg-white/15',
            )}
            size="sm"
            type="button"
            variant="ghost"
            onClick={() => {
              setShowCommentPins((current) => {
                const next = !current;

                if (!next) {
                  cancelPendingComment();
                  setActiveThreadPopoverId(undefined);
                  setActiveThreadMenuId(undefined);
                  setAnnotationMode('idle');
                }

                return next;
              });
            }}
          >
            {showCommentPins ? (
              <EyeOff className="h-[18px] w-[18px]" />
            ) : (
              <Eye className="h-[18px] w-[18px]" />
            )}
          </Button>
        </ToolbarTip>
        <ToolbarTip label={`Revision history: v${selectedRevision.version}`}>
          <Button
            aria-label={`Open revision history, currently version ${selectedRevision.version}`}
            className={cn(
              'h-9 rounded-full px-3 text-white hover:bg-white/10 hover:text-white',
              isReviewOpen && activeDrawerView === 'revisions' && 'bg-white/15',
            )}
            size="sm"
            type="button"
            variant="ghost"
            onClick={() => {
              setActiveDrawerView('revisions');
              setIsReviewOpen(true);
            }}
          >
            <GitCommitHorizontal className="h-[18px] w-[18px]" />
          </Button>
        </ToolbarTip>
        {canRevise ? (
          <ToolbarTip label="Share artifact">
            <Button
              aria-label="Open sharing settings"
              className={cn(
                'h-9 rounded-full px-3 text-white hover:bg-white/10 hover:text-white',
                isShareOpen && 'bg-white/15',
              )}
              size="sm"
              type="button"
              variant="ghost"
              onClick={() => {
                setAnnotationMode('idle');
                setActiveThreadPopoverId(undefined);
                setActiveThreadMenuId(undefined);
                setIsShareOpen(true);
              }}
            >
              <Share2 className="h-[18px] w-[18px]" />
            </Button>
          </ToolbarTip>
        ) : null}
        {canRevise ? (
          <ToolbarTip align="right" label="Rename or delete">
            <Button
              aria-label="Open artifact settings"
              className={cn(
                'h-9 rounded-full px-3 text-white hover:bg-white/10 hover:text-white',
                isSettingsOpen && 'bg-white/15',
              )}
              size="sm"
              type="button"
              variant="ghost"
              onClick={() => {
                setAnnotationMode('idle');
                setActiveThreadPopoverId(undefined);
                setActiveThreadMenuId(undefined);
                setIsSettingsOpen(true);
              }}
            >
              <Settings2 className="h-[18px] w-[18px]" />
            </Button>
          </ToolbarTip>
        ) : null}
        <ToolbarTip align="right" label="Theme">
          <ThemeToggle
            className="h-9 rounded-full px-3 text-white hover:bg-white/10 hover:text-white"
            iconClassName="h-5 w-5 [stroke-width:2.2]"
            showLabel={false}
            variant="ghost"
          />
        </ToolbarTip>
        <div className="relative">
          <ToolbarTip
            align="right"
            label={`Review threads (${openThreads.length} open)`}
          >
            <Button
              aria-label={`Open review drawer, ${openThreads.length} open threads`}
              className={cn(
                'h-9 rounded-full px-3 text-white hover:bg-white/10 hover:text-white',
                isReviewOpen && activeDrawerView === 'review' && 'bg-white/15',
              )}
              size="sm"
              type="button"
              variant="ghost"
              onClick={() => {
                const isSwitchingViews = activeDrawerView !== 'review';
                setActiveDrawerView('review');
                setActiveThreadPopoverId(undefined);
                setIsReviewOpen((current) =>
                  isSwitchingViews ? true : !current,
                );
              }}
            >
              <MessageSquareText className="h-[18px] w-[18px]" />
              <span className="sr-only">
                {isReviewOpen ? 'Hide review' : 'Review'}
              </span>
            </Button>
          </ToolbarTip>
          {openThreads.length ? (
            <span className="pointer-events-none absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
              {openThreads.length}
            </span>
          ) : null}
        </div>
      </div>

      {isShareOpen ? (
        <ShareDialog
          artifactId={artifact.id}
          artifactTitle={artifact.metadata.title}
          initialShares={shares}
          initialVisibility={artifact.metadata.visibility}
          ownerLabel={artifact.metadata.author.name}
          onChanged={() => {
            router.refresh();
          }}
          onClose={() => setIsShareOpen(false)}
        />
      ) : null}

      {isSettingsOpen ? (
        <ArtifactSettingsDialog
          artifactId={artifact.id}
          artifactTitle={artifact.metadata.title}
          onClose={() => setIsSettingsOpen(false)}
          onDeleted={() => router.push('/dashboard')}
          onRenamed={() => router.refresh()}
        />
      ) : null}

      {annotationMode === 'point' ? (
        <button
          aria-label="Place comment on artifact"
          className={cn(
            artifactSurfaceClass,
            'z-30 cursor-crosshair bg-primary/5',
          )}
          type="button"
          onClick={placeCommentAnchor}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setAnnotationMode('idle');
            }
          }}
        >
          <div className="absolute left-1/2 top-20 -translate-x-1/2 rounded-full border border-primary/30 bg-background px-3 py-1 text-xs text-primary shadow-sm">
            Click anywhere on the artifact to place a comment
          </div>
        </button>
      ) : null}

      {annotationMode === 'text' || annotationMode === 'element' ? (
        <div className={cn(artifactSurfaceClass, 'pointer-events-none z-30')}>
          <div className="absolute left-1/2 top-20 -translate-x-1/2 rounded-full border border-primary/30 bg-background px-3 py-1 text-xs text-primary shadow-sm">
            {annotationMode === 'text'
              ? 'Select text inside the artifact to comment'
              : 'Click an element inside the artifact to comment'}
          </div>
        </div>
      ) : null}

      {showCommentPins && threads.length ? (
        <div className={cn(artifactSurfaceClass, 'pointer-events-none z-20')}>
          {threads.map((thread, index) => {
            if (!isAnchorVisible(thread, index, artifactViewport)) {
              return null;
            }

            const position = getPinPosition(thread, index, artifactViewport);

            return (
              <button
                aria-label={`Open comment: ${thread.title}`}
                className={cn(
                  'pointer-events-auto absolute grid h-8 w-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border text-xs font-semibold shadow-sm transition',
                  thread.id === activeThreadId
                    ? 'border-primary bg-primary text-primary-foreground ring-4 ring-primary/15'
                    : 'border-background bg-primary text-primary-foreground hover:scale-105',
                  thread.status === 'resolved' && 'opacity-45',
                )}
                key={thread.id}
                style={position}
                type="button"
                onClick={() => openThreadPopover(thread.id)}
                onMouseEnter={() => setHighlightedAnchor(thread.anchor)}
                onMouseLeave={() => setHighlightedAnchor(undefined)}
              >
                {index + 1}
              </button>
            );
          })}
        </div>
      ) : null}

      {activeThreadPopover &&
      showCommentPins &&
      activeThreadPopoverPoint &&
      activeThreadPopoverVisible ? (
        <div
          className="fixed z-50 w-[min(360px,calc(100vw-2rem))] rounded-2xl border border-white/10 bg-neutral-950/95 p-4 text-white shadow-2xl shadow-black/30 backdrop-blur-xl"
          style={{
            left: `${activeThreadPopoverPoint.x}%`,
            top: `${activeThreadPopoverPoint.y}%`,
            transform: `translate(${
              activeThreadPopoverPoint.x > 62 ? 'calc(-100% - 14px)' : '14px'
            }, ${
              activeThreadPopoverPoint.y > 58 ? 'calc(-100% - 14px)' : '14px'
            })`,
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="grid h-6 w-6 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                  {activeThreadPopoverIndex + 1}
                </span>
                <Badge
                  tone={
                    activeThreadPopover.status === 'resolved'
                      ? 'success'
                      : activeThreadPopover.status === 'needs-revision'
                        ? 'warning'
                        : 'muted'
                  }
                >
                  {activeThreadPopover.status}
                </Badge>
              </div>
              <h3 className="mt-3 text-sm font-medium leading-5 text-white">
                {activeThreadPopover.title}
              </h3>
            </div>
            <button
              className="rounded-full px-2 py-1 text-xs text-white/55 hover:bg-white/10 hover:text-white"
              type="button"
              onClick={() => setActiveThreadPopoverId(undefined)}
            >
              Close
            </button>
          </div>
          {getAnchorSummary(activeThreadPopover.anchor) ? (
            <p className="mt-3 rounded-lg bg-white/10 p-3 text-xs leading-5 text-white/70">
              {getAnchorSummary(activeThreadPopover.anchor)}
            </p>
          ) : null}
          <div className="mt-3 max-h-36 space-y-3 overflow-auto">
            {activeThreadPopover.comments.map((comment) => (
              <div key={comment.id} className="text-sm">
                <p className="font-medium text-white">{comment.author.name}</p>
                <p className="mt-1 leading-5 text-white/65">
                  <MentionText names={mentionNames} text={comment.body} />
                </p>
              </div>
            ))}
          </div>
          <MentionTextarea
            className="min-h-16 w-full resize-none rounded-xl border border-white/10 bg-white/10 px-3 py-2 text-sm text-white outline-none placeholder:text-white/35 focus:ring-2 focus:ring-primary"
            disabled={!canComment}
            placeholder={
              canComment ? 'Reply to this thread' : lockedReplyPlaceholder
            }
            names={mentionNames}
            value={commentBodies[activeThreadPopover.id] ?? ''}
            wrapperClassName="mt-4"
            onValueChange={(value) =>
              setCommentBodies((current) => ({
                ...current,
                [activeThreadPopover.id]: value,
              }))
            }
          />
          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              className="rounded-full px-3 py-2 text-sm text-white/55 hover:bg-white/10 hover:text-white"
              type="button"
              onClick={() => selectThreadInDrawer(activeThreadPopover.id)}
            >
              Open details
            </button>
            <Button
              className="rounded-full bg-primary px-4 text-primary-foreground hover:bg-primary/90"
              disabled={
                !canComment ||
                pendingAction === `comment-${activeThreadPopover.id}`
              }
              size="sm"
              type="button"
              onClick={() => addComment(activeThreadPopover.id)}
            >
              {pendingAction === `comment-${activeThreadPopover.id}`
                ? 'Adding...'
                : 'Reply'}
            </Button>
          </div>
        </div>
      ) : null}

      {showCommentPins && pendingAnchor && pendingViewportPoint ? (
        <div className={cn(artifactSurfaceClass, 'pointer-events-none z-30')}>
          <button
            aria-label="Pending comment pin"
            className="absolute grid h-8 w-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-background bg-primary text-xs font-semibold text-primary-foreground shadow-sm ring-4 ring-primary/15"
            style={{
              left: `${pendingViewportPoint.x}%`,
              top: `${pendingViewportPoint.y}%`,
            }}
            type="button"
          >
            +
          </button>
        </div>
      ) : null}

      {showCommentPins &&
      pendingAnchor &&
      pendingPopoverPoint &&
      !isReviewOpen ? (
        <form
          className="fixed z-50 w-[min(340px,calc(100vw-2rem))] rounded-2xl border border-white/10 bg-neutral-950/95 p-4 text-white shadow-2xl shadow-black/30 backdrop-blur-xl"
          data-source="pin"
          style={{
            left: `${pendingPopoverPoint.x}%`,
            top: `${pendingPopoverPoint.y}%`,
            transform: `translate(${
              pendingPopoverPoint.x > 62 ? 'calc(-100% - 14px)' : '14px'
            }, ${pendingPopoverPoint.y > 58 ? 'calc(-100% - 14px)' : '14px'})`,
          }}
          onSubmit={createThread}
        >
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="truncate font-mono text-xs text-white/60">
              {getAnchorSummary(pendingAnchor) ||
                anchorLabel ||
                pendingAnchor.label}
            </p>
            <button
              className="rounded-full px-2 py-1 text-xs text-white/55 hover:bg-white/10 hover:text-white"
              type="button"
              onClick={cancelPendingComment}
            >
              Cancel
            </button>
          </div>
          <MentionTextarea
            autoFocus
            className="min-h-24 w-full resize-none rounded-xl border border-white/10 bg-white/10 px-3 py-2 text-sm text-white outline-none placeholder:text-white/35 focus:ring-2 focus:ring-primary"
            placeholder="What should change?"
            names={mentionNames}
            value={reviewBody}
            onValueChange={setReviewBody}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                cancelPendingComment();
              }
            }}
          />
          {actionError ? (
            <p className="mt-2 text-xs text-red-300">{actionError}</p>
          ) : null}
          <div className="mt-3 flex items-center justify-end gap-2">
            <button
              className="rounded-full px-3 py-2 text-sm text-white/55 hover:bg-white/10 hover:text-white"
              type="button"
              onClick={cancelPendingComment}
            >
              Cancel
            </button>
            <Button
              className="rounded-full bg-primary px-4 text-primary-foreground hover:bg-primary/90"
              disabled={pendingAction === 'thread' || !reviewBody.trim()}
              size="sm"
              type="submit"
            >
              {pendingAction === 'thread' ? 'Adding...' : 'Add'}
            </Button>
          </div>
        </form>
      ) : null}

      {isReviewOpen ? (
        <>
          <aside className="fixed bottom-0 right-0 top-0 z-50 w-full space-y-4 overflow-y-auto border-l border-border bg-background p-4 shadow-2xl shadow-black/10 md:w-[420px]">
            <div className="flex items-center justify-between gap-3 px-1">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
                  {activeDrawerView === 'review' ? 'Review' : 'Revisions'}
                </p>
                <p className="text-sm font-medium">{artifact.metadata.title}</p>
              </div>
              <Button
                aria-label="Close review drawer"
                className="h-9 w-9 rounded-full p-0"
                size="sm"
                type="button"
                variant="ghost"
                onClick={() => setIsReviewOpen(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            {actionError ? (
              <Card className="border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
                {actionError}
              </Card>
            ) : null}

            {activeDrawerView === 'review' ? (
              <section className="px-1">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <MessageSquareText className="h-4 w-4 text-primary" />
                    <h2 className="font-semibold">Comments</h2>
                  </div>
                  <div className="flex items-center gap-1">
                    <ToolbarTip label="Copy an agent-ready feedback prompt">
                      <Button
                        className="h-7 rounded-full px-2 text-xs text-muted-foreground"
                        size="sm"
                        type="button"
                        variant="ghost"
                        onClick={() => copyFeedback(feedbackPrompt, 'prompt')}
                      >
                        <Copy className="h-3 w-3" />
                        {copiedBundle === 'prompt' ? 'Copied' : 'Agent prompt'}
                      </Button>
                    </ToolbarTip>
                    <ToolbarTip
                      align="right"
                      label="Copy structured feedback JSON"
                    >
                      <Button
                        className="h-7 rounded-full px-2 text-xs text-muted-foreground"
                        size="sm"
                        type="button"
                        variant="ghost"
                        onClick={() => copyFeedback(feedbackJson, 'json')}
                      >
                        <Copy className="h-3 w-3" />
                        {copiedBundle === 'json' ? 'Copied' : 'JSON'}
                      </Button>
                    </ToolbarTip>
                  </div>
                </div>
                <div className="mt-4 flex items-center gap-4 border-b border-border">
                  <button
                    className={cn(
                      'inline-flex border-b-2 px-1 pb-2 text-sm font-medium transition',
                      reviewThreadFilter === 'remaining'
                        ? 'border-primary text-primary'
                        : 'border-b-0 text-muted-foreground hover:text-foreground',
                    )}
                    type="button"
                    onClick={() => setReviewThreadFilter('remaining')}
                  >
                    Remaining ({openThreads.length})
                  </button>
                  <button
                    className={cn(
                      'inline-flex border-b-2 px-1 pb-2 text-sm font-medium transition',
                      reviewThreadFilter === 'resolved'
                        ? 'border-primary text-primary'
                        : 'border-b-0 text-muted-foreground hover:text-foreground',
                    )}
                    type="button"
                    onClick={() => setReviewThreadFilter('resolved')}
                  >
                    Resolved ({resolvedThreads.length})
                  </button>
                </div>
                {!canComment ? (
                  <Card className="mt-4 border-primary/25 bg-primary/10 p-4">
                    <p className="text-sm font-medium">{lockedCommentTitle}</p>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">
                      {lockedCommentDescription}
                    </p>
                    {!isPrivateViewer ? (
                      <Button asChild className="mt-3" size="sm">
                        <Link href={isAuthenticated ? '/publish' : '/sign-in'}>
                          {isAuthenticated
                            ? 'Publish your own'
                            : 'Sign in to unlock'}
                        </Link>
                      </Button>
                    ) : null}
                  </Card>
                ) : null}
                {canRevise ? (
                  <AgentHandoffPanel
                    handoffs={handoffs}
                    isBusy={pendingAction === 'handoff'}
                    sendableCount={sendableThreads.length}
                    onCancel={cancelHandoff}
                    onSend={() =>
                      sendToAgent(sendableThreads.map((thread) => thread.id))
                    }
                  />
                ) : null}
                <div className="mt-5 space-y-3">
                  {visibleThreadEntries.length === 0 ? (
                    <p className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
                      {reviewThreadFilter === 'resolved'
                        ? 'No resolved threads yet.'
                        : 'No remaining threads. This artifact is ready for the next revision.'}
                    </p>
                  ) : (
                    visibleThreadEntries.map(({ thread, index }) => {
                      const firstComment = thread.comments[0];

                      return (
                        <div
                          className={cn(
                            'rounded-2xl border border-border bg-card p-4 shadow-sm transition',
                            thread.id === activeThreadId &&
                              'border-primary/40 ring-4 ring-primary/10',
                            thread.status === 'resolved' && 'opacity-70',
                          )}
                          id={`thread-${thread.id}`}
                          key={thread.id}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="grid h-7 w-7 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                                  {index + 1}
                                </span>
                                <Badge
                                  tone={
                                    thread.status === 'resolved'
                                      ? 'success'
                                      : thread.status === 'needs-revision'
                                        ? 'warning'
                                        : 'muted'
                                  }
                                >
                                  {thread.status}
                                </Badge>
                                {thread.status === 'resolved' ? null : (
                                  <HandoffBadge
                                    handoff={getThreadHandoff(thread.id)}
                                  />
                                )}
                              </div>
                              <h3 className="mt-3 text-sm font-medium leading-5">
                                {thread.title}
                              </h3>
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
                                  className="h-4 w-4 rounded border-border accent-primary"
                                  disabled={
                                    pendingAction ===
                                      `status-${thread.id}-resolved` ||
                                    pendingAction === `status-${thread.id}-open`
                                  }
                                  type="checkbox"
                                  onChange={(event) =>
                                    updateThreadStatus(
                                      thread.id,
                                      event.currentTarget.checked
                                        ? 'resolved'
                                        : 'open',
                                    )
                                  }
                                />
                              </ToolbarTip>
                              <ToolbarTip
                                align="right"
                                label="More comment actions"
                              >
                                <button
                                  aria-expanded={
                                    activeThreadMenuId === thread.id
                                  }
                                  aria-label="More comment actions"
                                  className="rounded-full p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
                                  type="button"
                                  onClick={() =>
                                    setActiveThreadMenuId((current) =>
                                      current === thread.id
                                        ? undefined
                                        : thread.id,
                                    )
                                  }
                                >
                                  <MoreVertical className="h-4 w-4" />
                                </button>
                              </ToolbarTip>
                              {activeThreadMenuId === thread.id ? (
                                <div className="app-popover absolute right-6 top-12 z-10 w-56 overflow-hidden rounded-xl p-1 text-sm text-popover-foreground shadow-xl">
                                  <button
                                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-secondary"
                                    type="button"
                                    onClick={() =>
                                      highlightThreadOnArtifact(thread, index)
                                    }
                                  >
                                    <MousePointer2 className="h-4 w-4 text-muted-foreground" />
                                    Highlight on artifact
                                  </button>
                                  {canRevise &&
                                  sendableThreads.includes(thread) ? (
                                    <button
                                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-secondary"
                                      disabled={pendingAction === 'handoff'}
                                      type="button"
                                      onClick={async () => {
                                        setActiveThreadMenuId(undefined);
                                        await sendToAgent([thread.id]);
                                      }}
                                    >
                                      <Bot className="h-4 w-4 text-muted-foreground" />
                                      Send to agent
                                    </button>
                                  ) : null}
                                  {thread.status !== 'resolved' ? (
                                    <button
                                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-secondary"
                                      disabled={
                                        pendingAction ===
                                        `status-${thread.id}-resolved`
                                      }
                                      type="button"
                                      onClick={async () => {
                                        setActiveThreadMenuId(undefined);
                                        await updateThreadStatus(
                                          thread.id,
                                          'resolved',
                                        );
                                      }}
                                    >
                                      <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
                                      Mark resolved
                                    </button>
                                  ) : (
                                    <button
                                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-secondary"
                                      disabled={
                                        pendingAction ===
                                        `status-${thread.id}-open`
                                      }
                                      type="button"
                                      onClick={async () => {
                                        setActiveThreadMenuId(undefined);
                                        await updateThreadStatus(
                                          thread.id,
                                          'open',
                                        );
                                      }}
                                    >
                                      <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
                                      Re-open
                                    </button>
                                  )}
                                  {thread.status !== 'needs-revision' ? (
                                    <button
                                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-secondary"
                                      disabled={
                                        pendingAction ===
                                        `status-${thread.id}-needs-revision`
                                      }
                                      type="button"
                                      onClick={async () => {
                                        setActiveThreadMenuId(undefined);
                                        await updateThreadStatus(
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
                                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-secondary"
                                    type="button"
                                    onClick={async () => {
                                      setActiveThreadMenuId(undefined);
                                      await copyThreadLink(thread.id);
                                    }}
                                  >
                                    <Copy className="h-4 w-4 text-muted-foreground" />
                                    {copiedBundle === `thread-${thread.id}`
                                      ? 'Copied link'
                                      : 'Get link to this comment'}
                                  </button>
                                </div>
                              ) : null}
                            </div>
                          </div>

                          {thread.anchor ? (
                            <p className="mt-4 rounded-xl bg-secondary/45 p-3 text-xs leading-5 text-muted-foreground">
                              {getAnchorSummary(thread.anchor)}
                            </p>
                          ) : null}
                          {thread.requestedChange ? (
                            <p className="mt-3 rounded-xl bg-primary/10 p-3 text-xs leading-5 text-muted-foreground">
                              {thread.requestedChange}
                            </p>
                          ) : null}

                          <div className="mt-4 space-y-4">
                            {thread.comments.map((comment) => (
                              <div className="flex gap-3" key={comment.id}>
                                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-secondary text-xs font-medium text-secondary-foreground">
                                  {getInitials(comment.author.name)}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                    <p className="text-sm font-medium">
                                      {comment.author.name}
                                    </p>
                                    <span className="text-xs text-muted-foreground">
                                      {formatCommentTime(comment.createdAt)}
                                    </span>
                                  </div>
                                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                                    <MentionText
                                      names={mentionNames}
                                      text={comment.body}
                                    />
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

                          <div className="mt-4 flex items-end gap-2 rounded-2xl border border-border bg-background px-3 py-2">
                            <MentionTextarea
                              className="min-h-8 w-full resize-none bg-transparent py-1 text-sm outline-none placeholder:text-muted-foreground"
                              disabled={!canComment}
                              placeholder={
                                canComment
                                  ? 'Reply or add others with @'
                                  : lockedReplyPlaceholder
                              }
                              names={mentionNames}
                              value={commentBodies[thread.id] ?? ''}
                              wrapperClassName="flex-1"
                              onValueChange={(value) =>
                                setCommentBodies((current) => ({
                                  ...current,
                                  [thread.id]: value,
                                }))
                              }
                            />
                            <Button
                              className="h-8 rounded-full px-3 text-xs"
                              disabled={
                                !canComment ||
                                !commentBodies[thread.id]?.trim() ||
                                pendingAction === `comment-${thread.id}`
                              }
                              size="sm"
                              type="button"
                              variant="outline"
                              onClick={() => addComment(thread.id)}
                            >
                              {pendingAction === `comment-${thread.id}`
                                ? 'Adding...'
                                : 'Reply'}
                            </Button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>
            ) : null}

            {activeDrawerView === 'revisions' ? (
              <Card className="p-5">
                <div className="flex items-start gap-3">
                  <GitCommitHorizontal className="mt-0.5 h-4 w-4 text-primary" />
                  <div>
                    <h2 className="font-semibold">Revision timeline</h2>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">
                      Select an earlier version to preview it. Agents and the
                      CLI submit new revisions.
                    </p>
                  </div>
                </div>
                <div className="mt-5 border-l border-border pl-4">
                  {artifact.revisions
                    .slice()
                    .reverse()
                    .map((revision) => (
                      <button
                        className={cn(
                          'relative mb-4 block w-full rounded-xl border bg-card p-4 text-left transition last:mb-0 hover:border-primary/50',
                          revision.id === selectedRevision.id
                            ? 'border-primary/45 bg-primary/10'
                            : 'border-border',
                        )}
                        key={revision.id}
                        type="button"
                        onClick={() => void selectRevision(revision)}
                      >
                        <span
                          className={cn(
                            'absolute left-[-1.35rem] top-5 h-2.5 w-2.5 rounded-full border bg-background',
                            revision.id === selectedRevision.id
                              ? 'border-primary bg-primary'
                              : 'border-border',
                          )}
                        />
                        <div className="flex items-center justify-between gap-3">
                          <Badge
                            tone={
                              revision.id === selectedRevision.id
                                ? 'default'
                                : 'muted'
                            }
                          >
                            v{revision.version}
                          </Badge>
                          <span className="flex items-center gap-1 text-xs text-muted-foreground">
                            <Clock3 className="h-3 w-3" />
                            {new Date(revision.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                        <p className="mt-3 text-sm text-muted-foreground">
                          {revision.summary}
                        </p>
                        {revision.id === artifact.currentRevisionId ? (
                          <p className="mt-2 font-mono text-[0.68rem] uppercase tracking-[0.14em] text-primary">
                            Current version
                          </p>
                        ) : null}
                      </button>
                    ))}
                </div>
              </Card>
            ) : null}
          </aside>
        </>
      ) : null}
    </div>
  );
}

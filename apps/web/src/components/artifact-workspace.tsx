'use client';

import {
  FormEvent,
  MouseEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Copy,
  Eye,
  EyeOff,
  MessageCircle,
  MousePointer2,
  MessageSquareText,
  Settings2,
  Share2,
  Type,
  X,
} from 'lucide-react';
import type {
  AgentFeedbackContext,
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
import { Button, Card, Shell, cn } from '@docscn/ui';
import {
  AgentHandoffPanel,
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
import {
  ArtifactThreadCard,
  getAnchorSummary,
  ThreadStatusBadge,
  ToolbarTip,
  type ThreadCardActions,
} from './artifact-thread-card';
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

/** Places a popover beside its pin and keeps it inside the page's sides. */
function getPopoverStyle(point: { x: number; y: number }, width: number) {
  const offset = point.x > 62 ? -(width + 14) : 14;

  return {
    left: `clamp(1rem, calc(${point.x}% + ${offset}px), max(1rem, calc(100% - ${width}px - 1rem)))`,
    top: `${point.y}%`,
    transform: `translateY(${point.y > 58 ? 'calc(-100% - 14px)' : '14px'})`,
  };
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
  /** Missing when storage could not return it. */
  currentHtml?: string;
}) {
  const router = useRouter();
  const [selectedRevisionId, setSelectedRevisionId] = useState(
    initialArtifact?.currentRevisionId,
  );
  const [earlierHtml, setEarlierHtml] = useState<Record<string, string>>({});
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewBody, setReviewBody] = useState('');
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

  async function copyFeedback(
    label: string,
    format: (context: AgentFeedbackContext) => string,
  ) {
    const context =
      artifact &&
      selectedRevision &&
      buildAgentFeedbackContext(artifact, selectedRevision.id, threads);

    await navigator.clipboard.writeText(context ? format(context) : '');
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
    setReviewTitle(
      annotation.kind === 'text' ? 'Text comment' : 'Element comment',
    );
    setReviewBody('');
    setActiveDrawerView('review');
    setIsReviewOpen(false);
    setActiveThreadPopoverId(undefined);
    setAnnotationMode('idle');
    setShowCommentPins(true);
  }

  function cancelPendingComment() {
    setPendingAnchor(undefined);
    setReviewBody('');
    setReviewTitle('');
    setActionError(undefined);
    setAnnotationMode('idle');
  }

  async function createThread(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = reviewBody.trim();
    const title =
      reviewTitle.trim() || pendingAnchor?.label || 'Pinned comment';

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
          status: reviewStatus,
          anchor: pendingAnchor,
        }),
      });

      if (!response.ok) {
        throw new Error('Could not create review thread.');
      }

      setReviewTitle('');
      setReviewBody('');
      setPendingAnchor(undefined);
      setIsReviewOpen(false);
      router.refresh();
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
        }),
      });

      if (!response.ok) {
        throw new Error('Could not add comment.');
      }

      setCommentBodies((current) => ({ ...current, [threadId]: '' }));
      router.refresh();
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

      router.refresh();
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

  const latestThreadCardActions: ThreadCardActions = {
    addComment,
    copyThreadLink,
    highlightThreadOnArtifact,
    sendToAgent,
    setDraft: (threadId, value) =>
      setCommentBodies((current) => ({ ...current, [threadId]: value })),
    setMenuOpen: (threadId, isOpen) =>
      setActiveThreadMenuId(isOpen ? threadId : undefined),
    updateThreadStatus,
  };
  const threadCardActionsRef = useRef(latestThreadCardActions);

  useEffect(() => {
    threadCardActionsRef.current = latestThreadCardActions;
  });

  // Keeps its identity, so typing or scrolling does not render every card.
  const [threadCardActions] = useState<ThreadCardActions>(() => ({
    addComment: (...args) => threadCardActionsRef.current.addComment(...args),
    copyThreadLink: (...args) =>
      threadCardActionsRef.current.copyThreadLink(...args),
    highlightThreadOnArtifact: (...args) =>
      threadCardActionsRef.current.highlightThreadOnArtifact(...args),
    sendToAgent: (...args) => threadCardActionsRef.current.sendToAgent(...args),
    setDraft: (...args) => threadCardActionsRef.current.setDraft(...args),
    setMenuOpen: (...args) => threadCardActionsRef.current.setMenuOpen(...args),
    updateThreadStatus: (...args) =>
      threadCardActionsRef.current.updateThreadStatus(...args),
  }));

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
          <h1 className="text-3xl font-extrabold tracking-tight">
            No artifact found
          </h1>
          <p className="mt-3 text-muted-foreground">
            {isAuthenticated
              ? 'The link may be wrong, or your account may not have access to this artifact.'
              : 'The link may be wrong, or the artifact may be private. If it was shared with you, sign in to open it.'}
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
    'fixed bottom-14 left-0 right-0 top-14 overflow-hidden transition-[right] duration-200 lg:bottom-0',
    isReviewOpen && sidebarWidthClass,
  );
  const popoverLayerClass = 'pointer-events-none z-40 overflow-visible';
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
            {selectedRevision.id === artifact.currentRevisionId
              ? 'This artifact could not be loaded. Try again in a few minutes.'
              : `Loading v${selectedRevision.version}...`}
          </p>
        ) : (
          <ArtifactFrame
            annotationBridgeId={annotationBridgeId}
            annotationMode={annotationMode}
            className="h-full border-0"
            html={selectedHtml}
            iframeClassName="h-full"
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

      <header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center gap-3 border-b-2 border-foreground bg-background px-2 sm:px-4">
        <Button
          asChild
          className="h-10 w-10 shrink-0 px-0"
          size="sm"
          variant="ghost"
        >
          <Link
            aria-label={isAuthenticated ? 'Your pages' : 'docscn home'}
            href={isAuthenticated ? '/dashboard' : '/'}
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
        </Button>
        <h1 className="min-w-0 truncate font-bold tracking-tight">
          {artifact.metadata.title}
        </h1>
        <button
          aria-label={`Open revision history, currently version ${selectedRevision.version}`}
          className="h-10 shrink-0 px-2 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          type="button"
          onClick={() => {
            setActiveDrawerView('revisions');
            setIsReviewOpen(true);
          }}
        >
          Version {selectedRevision.version}
        </button>
      </header>

      <div className="fixed inset-x-0 bottom-0 z-40 flex h-14 items-center justify-center gap-0.5 border-t-2 border-foreground bg-background px-2 lg:inset-x-auto lg:bottom-auto lg:right-4 lg:top-0 lg:z-[55] lg:h-[calc(3.5rem-2px)] lg:border-0 lg:px-0">
        <ToolbarTip side="bottom" label="Point comment">
          <Button
            aria-label="Place a point comment"
            className={cn(
              'h-10 w-10 px-0',
              annotationMode === 'point' &&
                'bg-mark text-mark-foreground hover:bg-mark',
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
            <MessageCircle className="h-5 w-5" />
          </Button>
        </ToolbarTip>
        <ToolbarTip side="bottom" label="Text annotation">
          <Button
            aria-label="Annotate selected text"
            className={cn(
              'h-10 w-10 px-0',
              annotationMode === 'text' &&
                'bg-mark text-mark-foreground hover:bg-mark',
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
            <Type className="h-5 w-5" />
          </Button>
        </ToolbarTip>
        <ToolbarTip side="bottom" label="Element annotation">
          <Button
            aria-label="Annotate an element"
            className={cn(
              'h-10 w-10 px-0',
              annotationMode === 'element' &&
                'bg-mark text-mark-foreground hover:bg-mark',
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
            <MousePointer2 className="h-5 w-5" />
          </Button>
        </ToolbarTip>
        <div className="mx-1 h-6 w-px bg-border" />
        <ToolbarTip
          side="bottom"
          label={showCommentPins ? 'Hide comment pins' : 'Show comment pins'}
        >
          <Button
            aria-label={
              showCommentPins ? 'Hide comment pins' : 'Show comment pins'
            }
            className={cn('h-10 w-10 px-0', !showCommentPins && 'bg-secondary')}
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
              <EyeOff className="h-5 w-5" />
            ) : (
              <Eye className="h-5 w-5" />
            )}
          </Button>
        </ToolbarTip>
        {canRevise ? (
          <ToolbarTip side="bottom" label="Share artifact">
            <Button
              aria-label="Open sharing settings"
              className={cn('h-10 w-10 px-0', isShareOpen && 'bg-secondary')}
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
              <Share2 className="h-5 w-5" />
            </Button>
          </ToolbarTip>
        ) : null}
        {canRevise ? (
          <ToolbarTip side="bottom" align="right" label="Rename or delete">
            <Button
              aria-label="Open artifact settings"
              className={cn('h-10 w-10 px-0', isSettingsOpen && 'bg-secondary')}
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
              <Settings2 className="h-5 w-5" />
            </Button>
          </ToolbarTip>
        ) : null}
        <ToolbarTip side="bottom" align="right" label="Theme">
          <ThemeToggle
            className="h-10 w-10 px-0"
            iconClassName="h-5 w-5"
            variant="ghost"
          />
        </ToolbarTip>
        <div className="relative">
          <ToolbarTip
            side="bottom"
            align="right"
            label={`Review threads (${openThreads.length} open)`}
          >
            <Button
              aria-label={`Open review drawer, ${openThreads.length} open threads`}
              className={cn(
                'h-10 w-10 px-0',
                isReviewOpen && activeDrawerView === 'review' && 'bg-secondary',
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
              <MessageSquareText className="h-5 w-5" />
              <span className="sr-only">
                {isReviewOpen ? 'Hide review' : 'Review'}
              </span>
            </Button>
          </ToolbarTip>
          {openThreads.length ? (
            <span className="marked pointer-events-none absolute right-0 top-0 grid h-[1.125rem] min-w-[1.125rem] place-items-center px-1 text-[0.6875rem] font-bold leading-none">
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
          className={cn(artifactSurfaceClass, 'z-30 cursor-crosshair')}
          type="button"
          onClick={placeCommentAnchor}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setAnnotationMode('idle');
            }
          }}
        >
          <div className="absolute left-1/2 top-4 w-max max-w-[calc(100%-2rem)] -translate-x-1/2 bg-[#141414] px-3 py-1.5 text-sm font-semibold text-white">
            Click anywhere on the artifact to place a comment
          </div>
        </button>
      ) : null}

      {annotationMode === 'text' || annotationMode === 'element' ? (
        <div className={cn(artifactSurfaceClass, 'pointer-events-none z-30')}>
          <div className="absolute left-1/2 top-4 w-max max-w-[calc(100%-2rem)] -translate-x-1/2 bg-[#141414] px-3 py-1.5 text-sm font-semibold text-white">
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
                  'pointer-events-auto absolute grid h-8 w-8 -translate-x-1/2 -translate-y-1/2 place-items-center border-2 border-[#141414] bg-mark text-sm font-extrabold text-mark-foreground',
                  thread.id === activeThreadId && 'z-10 ring-4 ring-[#141414]',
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
        <div className={cn(artifactSurfaceClass, popoverLayerClass)}>
          <div
            className="app-popover pointer-events-auto absolute z-50 w-[min(360px,calc(100vw-2rem))] p-4 text-popover-foreground"
            style={getPopoverStyle(activeThreadPopoverPoint, 360)}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="marked grid h-7 w-7 place-items-center text-sm font-extrabold">
                    {activeThreadPopoverIndex + 1}
                  </span>
                  <ThreadStatusBadge status={activeThreadPopover.status} />
                </div>
                <h3 className="mt-3 text-sm font-semibold leading-5">
                  {activeThreadPopover.title}
                </h3>
              </div>
              <button
                className="px-2 py-1 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
                type="button"
                onClick={() => setActiveThreadPopoverId(undefined)}
              >
                Close
              </button>
            </div>
            {getAnchorSummary(activeThreadPopover.anchor) ? (
              <p className="mt-3 bg-secondary p-3 text-sm leading-5">
                {getAnchorSummary(activeThreadPopover.anchor)}
              </p>
            ) : null}
            <div className="mt-3 max-h-36 space-y-3 overflow-auto">
              {activeThreadPopover.comments.map((comment) => (
                <div key={comment.id} className="text-sm">
                  <p className="font-semibold">{comment.author.name}</p>
                  <p className="mt-1 leading-5 text-foreground">
                    <MentionText names={mentionNames} text={comment.body} />
                  </p>
                </div>
              ))}
            </div>
            <MentionTextarea
              className="min-h-16 w-full resize-none app-field px-3 py-2 text-sm"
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
                className="px-3 py-2 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
                type="button"
                onClick={() => selectThreadInDrawer(activeThreadPopover.id)}
              >
                Open details
              </button>
              <Button
                className="px-4"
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
        </div>
      ) : null}

      {showCommentPins && pendingAnchor && pendingViewportPoint ? (
        <div className={cn(artifactSurfaceClass, 'pointer-events-none z-30')}>
          <button
            aria-label="Pending comment pin"
            className="absolute grid h-8 w-8 -translate-x-1/2 -translate-y-1/2 place-items-center border-2 border-[#141414] bg-mark text-sm font-extrabold text-mark-foreground"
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
        <div className={cn(artifactSurfaceClass, popoverLayerClass)}>
          <form
            className="app-popover pointer-events-auto absolute z-50 w-[min(340px,calc(100vw-2rem))] p-4 text-popover-foreground"
            style={getPopoverStyle(pendingPopoverPoint, 340)}
            onSubmit={createThread}
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="truncate font-mono text-xs text-muted-foreground">
                {getAnchorSummary(pendingAnchor) || pendingAnchor.label}
              </p>
              <button
                className="px-2 py-1 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
                type="button"
                onClick={cancelPendingComment}
              >
                Cancel
              </button>
            </div>
            <MentionTextarea
              autoFocus
              className="min-h-24 w-full resize-none app-field px-3 py-2 text-sm"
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
              <p className="mt-2 text-xs text-destructive">{actionError}</p>
            ) : null}
            <div className="mt-3 flex items-center justify-end gap-2">
              <button
                className="px-3 py-2 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
                type="button"
                onClick={cancelPendingComment}
              >
                Cancel
              </button>
              <Button
                className="px-4"
                disabled={pendingAction === 'thread' || !reviewBody.trim()}
                size="sm"
                type="submit"
              >
                {pendingAction === 'thread' ? 'Adding...' : 'Add'}
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      {isReviewOpen ? (
        <>
          <aside
            aria-label={activeDrawerView === 'review' ? 'Comments' : 'Versions'}
            className="fixed bottom-0 right-0 top-14 z-50 flex w-full flex-col overflow-y-auto border-foreground bg-background md:w-[420px] md:border-l-2"
          >
            <div className="flex items-center justify-between gap-3 px-5 pt-5">
              <h2 className="text-2xl font-extrabold tracking-[-0.03em]">
                {activeDrawerView === 'revisions'
                  ? 'Versions'
                  : openThreads.length
                    ? `${openThreads.length} ${openThreads.length === 1 ? 'comment' : 'comments'} open`
                    : 'No open comments'}
              </h2>
              <Button
                aria-label="Close review drawer"
                className="h-10 w-10 px-0"
                size="sm"
                type="button"
                variant="ghost"
                onClick={() => setIsReviewOpen(false)}
              >
                <X className="h-5 w-5" />
              </Button>
            </div>
            {actionError ? (
              <Card className="mx-5 mt-4 border-destructive p-4 text-sm text-destructive">
                {actionError}
              </Card>
            ) : null}

            {activeDrawerView === 'review' ? (
              <section className="flex flex-1 flex-col px-5 pt-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-1">
                    <ToolbarTip label="Copy an agent-ready feedback prompt">
                      <Button
                        className="h-8 px-2 text-sm font-medium text-muted-foreground first:pl-0"
                        size="sm"
                        type="button"
                        variant="ghost"
                        onClick={() =>
                          copyFeedback('prompt', formatAgentFeedbackPrompt)
                        }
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
                        className="h-8 px-2 text-sm font-medium text-muted-foreground first:pl-0"
                        size="sm"
                        type="button"
                        variant="ghost"
                        onClick={() =>
                          copyFeedback('json', formatAgentFeedbackJson)
                        }
                      >
                        <Copy className="h-3 w-3" />
                        {copiedBundle === 'json' ? 'Copied' : 'JSON'}
                      </Button>
                    </ToolbarTip>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-5 border-b border-border">
                  <button
                    className={cn(
                      '-mb-px border-b-4 pb-2 pt-1 text-[0.9375rem] font-semibold',
                      reviewThreadFilter === 'remaining'
                        ? 'border-foreground'
                        : 'border-transparent text-muted-foreground hover:text-foreground',
                    )}
                    type="button"
                    onClick={() => setReviewThreadFilter('remaining')}
                  >
                    Remaining ({openThreads.length})
                  </button>
                  <button
                    className={cn(
                      '-mb-px border-b-4 pb-2 pt-1 text-[0.9375rem] font-semibold',
                      reviewThreadFilter === 'resolved'
                        ? 'border-foreground'
                        : 'border-transparent text-muted-foreground hover:text-foreground',
                    )}
                    type="button"
                    onClick={() => setReviewThreadFilter('resolved')}
                  >
                    Resolved ({resolvedThreads.length})
                  </button>
                </div>
                {!canComment ? (
                  <Card className="mt-4 border-2 border-foreground p-4">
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
                <div className="mb-6 divide-y divide-border">
                  {visibleThreadEntries.length === 0 ? (
                    <p className="py-5 leading-6 text-muted-foreground">
                      {reviewThreadFilter === 'resolved'
                        ? 'No resolved threads yet.'
                        : 'No remaining threads. This artifact is ready for the next revision.'}
                    </p>
                  ) : (
                    visibleThreadEntries.map(({ thread, index }) => (
                      <ArtifactThreadCard
                        actions={threadCardActions}
                        canComment={canComment}
                        canSendToAgent={
                          canRevise && sendableThreads.includes(thread)
                        }
                        draft={commentBodies[thread.id] ?? ''}
                        handoff={getThreadHandoff(thread.id)}
                        index={index}
                        isActive={thread.id === activeThreadId}
                        isLinkCopied={copiedBundle === `thread-${thread.id}`}
                        isMenuOpen={activeThreadMenuId === thread.id}
                        key={thread.id}
                        mentionNames={mentionNames}
                        pendingAction={
                          pendingAction === 'handoff' ||
                          pendingAction?.includes(thread.id)
                            ? pendingAction
                            : undefined
                        }
                        replyPlaceholder={
                          canComment
                            ? 'Reply or add others with @'
                            : lockedReplyPlaceholder
                        }
                        thread={thread}
                      />
                    ))
                  )}
                </div>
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
              </section>
            ) : null}

            {activeDrawerView === 'revisions' ? (
              <section className="px-5 pb-6 pt-2">
                <p className="leading-6 text-muted-foreground">
                  Pick a version to look at it. Agents and the CLI publish new
                  ones.
                </p>
                <ol className="mt-5 border-t-2 border-foreground">
                  {artifact.revisions
                    .slice()
                    .reverse()
                    .map((revision) => (
                      <li className="border-b border-border" key={revision.id}>
                        <button
                          aria-current={
                            revision.id === selectedRevision.id || undefined
                          }
                          className={cn(
                            'block w-full px-3 py-4 text-left',
                            revision.id === selectedRevision.id
                              ? 'bg-foreground text-background'
                              : 'hover:bg-secondary',
                          )}
                          type="button"
                          onClick={() => void selectRevision(revision)}
                        >
                          <span className="flex items-baseline justify-between gap-3">
                            <span className="font-bold">
                              v{revision.version}
                              {revision.id === artifact.currentRevisionId
                                ? ', current'
                                : ''}
                            </span>
                            <span className="text-sm">
                              {new Date(
                                revision.createdAt,
                              ).toLocaleDateString()}
                            </span>
                          </span>
                          <span className="mt-1 block text-sm leading-6">
                            {revision.summary}
                          </span>
                        </button>
                      </li>
                    ))}
                </ol>
              </section>
            ) : null}
          </aside>
        </>
      ) : null}
    </div>
  );
}

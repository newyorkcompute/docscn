'use client';

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from 'react';
import { MessageSquarePlus, X } from 'lucide-react';
import { Button } from '@docscn/ui';

/** The sample report already has comments 1 and 2. */
export const sampleCommentCount = 2;

const popoverWidth = 340;
const highlightName = 'home-comment';

/** Where the marked words are, in pixels from the top left of the wrapper. */
interface Place {
  bottom: number;
  left: number;
  right: number;
  rootWidth: number;
  top: number;
}

interface Anchor {
  place: Place;
  range: Range;
}

interface HomeComment extends Anchor {
  body: string;
  isOnReport: boolean;
  number: number;
  quote: string;
}

interface HomeCommentsValue {
  commentOnSample: () => void;
  removeComment: (number: number) => void;
  reportComments: { body: string; number: number }[];
}

const HomeCommentsContext = createContext<HomeCommentsValue | undefined>(
  undefined,
);

export function useHomeComments() {
  const value = useContext(HomeCommentsContext);

  if (!value) {
    throw new Error('useHomeComments needs a HomeComments parent.');
  }

  return value;
}

/**
 * Shrinks a range to the text it covers. A triple click, for example, ends at
 * the start of the next block, which may be outside the commentable area.
 */
function trimToText(range: Range) {
  const walker = document.createTreeWalker(
    range.commonAncestorContainer,
    NodeFilter.SHOW_TEXT,
  );
  const trimmed = document.createRange();
  let hasText = false;

  for (
    let node: Node | null =
      walker.root.nodeType === Node.TEXT_NODE ? walker.root : walker.nextNode();
    node;
    node = walker.nextNode()
  ) {
    if (!range.intersectsNode(node)) {
      continue;
    }

    const text = node.nodeValue ?? '';
    const from = node === range.startContainer ? range.startOffset : 0;
    const to = node === range.endContainer ? range.endOffset : text.length;
    const selected = text.slice(from, to);

    if (!selected.trim()) {
      continue;
    }

    if (!hasText) {
      trimmed.setStart(
        node,
        from + selected.length - selected.trimStart().length,
      );
      hasText = true;
    }

    trimmed.setEnd(node, from + selected.trimEnd().length);
  }

  return hasText ? trimmed : undefined;
}

function canCommentOn(root: HTMLElement, node: Node) {
  return (
    root.contains(node) && !node.parentElement?.closest('[data-no-comments]')
  );
}

function measure(root: HTMLElement, range: Range): Place {
  const origin = root.getBoundingClientRect();
  const rects = range.getClientRects();
  const last = rects[rects.length - 1] ?? range.getBoundingClientRect();

  return {
    bottom: last.bottom - origin.top,
    left: last.left - origin.left,
    right: last.right - origin.left,
    rootWidth: origin.width,
    top: last.top - origin.top,
  };
}

function getPopoverStyle(place: Place, width: number): CSSProperties {
  return {
    left: Math.max(16, Math.min(place.left, place.rootWidth - width - 16)),
    top: place.bottom + 10,
  };
}

function scrollIntoView(element: HTMLElement | null) {
  element?.scrollIntoView({ block: 'nearest' });
}

/**
 * Lets visitors try commenting on the text inside it. Comments stay in this
 * component's state, so nothing is sent and a refresh clears them.
 */
export function HomeComments({ children }: { children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const nextNumberRef = useRef(sampleCommentCount + 1);
  const [comments, setComments] = useState<HomeComment[]>([]);
  const [selected, setSelected] = useState<Anchor>();
  const [draft, setDraft] = useState<Anchor>();
  const [body, setBody] = useState('');
  const [openNumber, setOpenNumber] = useState<number>();
  const [status, setStatus] = useState('');
  const openComment = comments.find(({ number }) => number === openNumber);

  useEffect(() => {
    let isPointerDown = false;
    let timer: number | undefined;

    function readSelection() {
      const root = rootRef.current;
      const selection = window.getSelection();

      if (!root || isPointerDown) {
        return;
      }

      const range =
        selection && selection.rangeCount > 0 && !selection.isCollapsed
          ? trimToText(selection.getRangeAt(0))
          : undefined;

      setSelected(
        range &&
          canCommentOn(root, range.startContainer) &&
          canCommentOn(root, range.endContainer)
          ? { place: measure(root, range), range }
          : undefined,
      );
    }

    // Touch selection handles send no pointer events, so wait for a pause.
    function scheduleRead() {
      window.clearTimeout(timer);
      timer = window.setTimeout(readSelection, 150);
    }

    function handlePointerDown() {
      isPointerDown = true;
    }

    function handlePointerEnd() {
      isPointerDown = false;
      scheduleRead();
    }

    document.addEventListener('selectionchange', scheduleRead);
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('pointerup', handlePointerEnd);
    document.addEventListener('pointercancel', handlePointerEnd);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('selectionchange', scheduleRead);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('pointerup', handlePointerEnd);
      document.removeEventListener('pointercancel', handlePointerEnd);
    };
  }, []);

  useEffect(() => {
    const root = rootRef.current;

    if (!root) {
      return;
    }

    const observer = new ResizeObserver(() => {
      const move = <T extends Anchor>(anchor: T): T => ({
        ...anchor,
        place: measure(root, anchor.range),
      });

      setComments((current) => current.map(move));
      setDraft((current) => current && move(current));
      setSelected((current) => current && move(current));
    });

    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  // Highlights paint over the text without changing the DOM React manages.
  // Browsers without them still show the numbers.
  useEffect(() => {
    if (!('highlights' in CSS)) {
      return;
    }

    const ranges = [...comments, ...(draft ? [draft] : [])].map(
      ({ range }) => range,
    );

    CSS.highlights.set(highlightName, new Highlight(...ranges));
    return () => {
      CSS.highlights.delete(highlightName);
    };
  }, [comments, draft]);

  function startDraft(anchor: Anchor) {
    window.getSelection()?.removeAllRanges();
    setSelected(undefined);
    setOpenNumber(undefined);
    setDraft(anchor);
  }

  function cancelDraft() {
    setDraft(undefined);
    setBody('');
  }

  function commentOnSample() {
    const root = rootRef.current;
    const sample = root?.querySelector('[data-comment-sample]');

    if (root && sample) {
      const range = document.createRange();

      range.selectNodeContents(sample);
      startDraft({ place: measure(root, range), range });
    }
  }

  function removeComment(number: number) {
    setComments((current) =>
      current.filter((comment) => comment.number !== number),
    );
    setOpenNumber(undefined);
    setStatus(`Comment ${number} deleted`);
  }

  function addComment(event: FormEvent) {
    event.preventDefault();

    if (!draft || !body.trim()) {
      return;
    }

    const number = nextNumberRef.current++;
    const isOnReport = Boolean(
      draft.range.startContainer.parentElement?.closest('[data-report]'),
    );

    setComments((current) => [
      ...current,
      {
        ...draft,
        body: body.trim(),
        isOnReport,
        number,
        quote: draft.range.toString().replace(/\s+/g, ' '),
      },
    ]);
    cancelDraft();
    setStatus(`Comment ${number} added`);

    // On a wide screen the report lists its comments right beside it.
    if (!isOnReport || !window.matchMedia('(min-width: 64rem)').matches) {
      setOpenNumber(number);
    }
  }

  return (
    <HomeCommentsContext.Provider
      value={{
        commentOnSample,
        removeComment,
        reportComments: comments.filter(({ isOnReport }) => isOnReport),
      }}
    >
      <div className="relative" ref={rootRef}>
        {children}
        <div data-no-comments>
          <p className="sr-only" role="status">
            {status}
          </p>
          {comments.map(({ number, place }) => (
            <button
              aria-expanded={number === openNumber}
              aria-label={`Your comment ${number}`}
              // Takes the focus over from the comment box that just closed.
              autoFocus
              className="absolute z-10 -translate-y-[85%] bg-[#141414] px-1.5 py-1 text-xs font-bold leading-none text-mark"
              key={number}
              style={{ left: place.right, top: place.top }}
              type="button"
              onClick={() =>
                setOpenNumber(number === openNumber ? undefined : number)
              }
            >
              {number}
            </button>
          ))}

          {selected ? (
            <Button
              className="absolute z-40 gap-2"
              size="sm"
              style={getPopoverStyle(selected.place, 120)}
              type="button"
              // Keep the text selected until the click arrives.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => startDraft(selected)}
            >
              <MessageSquarePlus className="h-4 w-4" />
              Comment
            </Button>
          ) : null}

          {draft ? (
            <form
              aria-label="Try a comment"
              className="app-popover absolute z-40 w-[min(340px,calc(100vw-2rem))] scroll-mb-4 scroll-mt-36 p-4 text-popover-foreground"
              ref={scrollIntoView}
              style={getPopoverStyle(draft.place, popoverWidth)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  cancelDraft();
                }
              }}
              onSubmit={addComment}
            >
              <p className="truncate text-sm text-muted-foreground">
                &ldquo;{draft.range.toString().replace(/\s+/g, ' ')}&rdquo;
              </p>
              <textarea
                aria-label="Comment"
                autoFocus
                className="app-field mt-3 block min-h-20 w-full resize-none px-3 py-2 text-base sm:text-sm"
                maxLength={500}
                placeholder="What should change?"
                value={body}
                onChange={(event) => setBody(event.target.value)}
              />
              <div className="mt-3 flex items-center justify-end gap-2">
                <p className="mr-auto text-xs leading-4 text-muted-foreground">
                  Just a demo. A refresh clears it.
                </p>
                <Button
                  size="sm"
                  type="button"
                  variant="ghost"
                  onClick={cancelDraft}
                >
                  Cancel
                </Button>
                <Button disabled={!body.trim()} size="sm" type="submit">
                  Add
                </Button>
              </div>
            </form>
          ) : null}

          {openComment ? (
            <div
              aria-label={`Comment ${openComment.number}`}
              className="app-popover absolute z-30 w-[min(340px,calc(100vw-2rem))] scroll-mb-4 scroll-mt-36 p-4 text-popover-foreground"
              ref={scrollIntoView}
              role="group"
              style={getPopoverStyle(openComment.place, popoverWidth)}
            >
              <div className="flex items-center gap-3">
                <span className="marked grid h-7 min-w-7 place-items-center px-1 text-sm font-extrabold">
                  {openComment.number}
                </span>
                <p className="font-bold">You</p>
                <Button
                  aria-label="Close comment"
                  className="ml-auto h-8 w-8 px-0"
                  size="sm"
                  type="button"
                  variant="ghost"
                  onClick={() => setOpenNumber(undefined)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <p className="mt-2 truncate text-sm text-muted-foreground">
                &ldquo;{openComment.quote}&rdquo;
              </p>
              <p className="mt-1 max-h-48 overflow-y-auto whitespace-pre-wrap break-words leading-6">
                {openComment.body}
              </p>
              <div className="mt-3 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                <p>Just a demo. A refresh clears it.</p>
                <button
                  className="underline underline-offset-4 hover:text-foreground"
                  type="button"
                  onClick={() => removeComment(openComment.number)}
                >
                  Delete
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </HomeCommentsContext.Provider>
  );
}

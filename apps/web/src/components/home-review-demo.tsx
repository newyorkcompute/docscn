'use client';

import { type ReactNode } from 'react';
import { sampleCommentCount, useHomeComments } from './home-comments';

const timeline: { time: string; event: ReactNode }[] = [
  { time: '14:02', event: 'Config change cfg-9a12 promoted to production.' },
  {
    time: '14:06',
    event: 'Impact starts. Sync workers queue on pool checkout.',
  },
  { time: '14:07', event: 'Alert fires. Devon, on call, acknowledges.' },
  {
    time: '14:31',
    event: (
      <>
        <Commented number={2}>Mira notices pool-wait saturation.</Commented>{' '}
        Investigation pivots to config.
      </>
    ),
  },
  {
    time: '14:44',
    event: 'Mitigated. cfg-9a12 reverted, worker fleet cycled.',
  },
];

const errorRates = [
  6, 5, 7, 6, 44, 78, 90, 86, 92, 84, 88, 80, 90, 84, 60, 12, 6, 6, 5,
];

function Commented({
  children,
  number,
}: {
  children: ReactNode;
  number: number;
}) {
  return (
    <>
      <span className="marked py-0.5">{children}</span>
      <sup className="bg-[#141414] px-1.5 py-0.5 text-xs font-bold leading-none text-mark">
        {number}
      </sup>
    </>
  );
}

function Comment({
  author,
  children,
  number,
  onDelete,
}: {
  author: string;
  children: ReactNode;
  number: number;
  onDelete?: () => void;
}) {
  return (
    <li className="flex gap-3">
      <span className="grid h-7 w-7 shrink-0 place-items-center bg-[#141414] text-sm font-extrabold text-mark">
        {number}
      </span>
      <div className="min-w-0 leading-6">
        <p className="font-bold">{author}</p>
        <p className="whitespace-pre-wrap break-words">{children}</p>
        {onDelete ? (
          <button
            aria-label={`Delete comment ${number}`}
            className="mt-1 text-sm underline underline-offset-4"
            type="button"
            onClick={onDelete}
          >
            Delete
          </button>
        ) : null}
      </div>
    </li>
  );
}

/**
 * A sample page with comments on it. The page is an incident report from the
 * starter templates. It stays light in dark mode, as a published page would.
 * Visitors can add their own comments, which are listed after the sample ones.
 */
export function HomeReviewDemo() {
  const { commentOnSample, removeComment, reportComments } = useHomeComments();

  return (
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-12">
      <div
        className="grid gap-6 bg-white p-5 font-[Arial,Helvetica,sans-serif] text-[#1a1a1a] sm:p-10 lg:px-16 lg:py-14"
        data-report
      >
        <div>
          <p className="text-sm text-[#595959]">
            INC-2025-0412, resolved, owner Devon Park
          </p>
          <p className="mt-2 text-3xl font-bold leading-tight tracking-tight sm:text-[2.375rem]">
            Elevated 502s on task sync
          </p>
          <p className="mt-3 max-w-[60ch] leading-7 sm:text-[1.0625rem]">
            A config rollout lowered the connection-pool limit on the sync
            workers from 64 to 8. The sync API{' '}
            <Commented number={1}>
              returned 502s for roughly 21% of requests
            </Commented>{' '}
            over 47 minutes. <span data-comment-sample>No data was lost.</span>
          </p>
        </div>
        <div aria-hidden="true" className="flex h-[5.875rem] items-end gap-1">
          {errorRates.map((height, index) => (
            <i
              className={
                height > 20 ? 'flex-1 bg-[#d3341f]' : 'flex-1 bg-[#1a1a1a]'
              }
              key={index}
              style={{ height }}
            />
          ))}
        </div>
        <dl>
          {timeline.map(({ event, time }) => (
            <div
              className="flex gap-5 border-t border-[#dcdcdc] py-2.5 text-[0.9375rem] leading-6"
              key={time}
            >
              <dt className="w-12 shrink-0 font-bold tabular-nums">{time}</dt>
              <dd>{event}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="grid gap-9 lg:pt-28" data-no-comments>
        <ul className="grid gap-9">
          <Comment author="Priya" number={1}>
            21% of all requests, or only sync?
          </Comment>
          <Comment author="Sam" number={2}>
            Which dashboard? Link it so the next on-call can find it.
          </Comment>
          {reportComments.map(({ body, number }) => (
            <Comment
              author="You"
              key={number}
              number={number}
              onDelete={() => removeComment(number)}
            >
              {body}
            </Comment>
          ))}
        </ul>
        <div className="border-t-2 border-[#141414] pt-5">
          <p className="text-[1.375rem] font-bold leading-7 tracking-tight">
            Your turn
          </p>
          <p className="mt-3 leading-6">
            Select any words on this page, or{' '}
            <button
              className="font-semibold underline underline-offset-4"
              type="button"
              onClick={commentOnSample}
            >
              comment on this report
            </button>
            .
          </p>
        </div>
        <div className="border-t-2 border-[#141414] pt-5">
          <p className="text-[1.375rem] font-bold leading-7 tracking-tight">
            Claude is working on {sampleCommentCount + reportComments.length}{' '}
            comments
          </p>
          <p className="mt-3 leading-6">
            Version 4 will replace this page. The link stays the same.
          </p>
        </div>
      </div>
    </div>
  );
}

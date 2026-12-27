import { cn } from '@docscn/ui';

/** The name reads as docs + cn, so only `cn` is marked. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'whitespace-nowrap text-2xl font-extrabold tracking-[-0.03em]',
        className,
      )}
    >
      docs<span className="marked px-1 pb-0.5">cn</span>
    </span>
  );
}

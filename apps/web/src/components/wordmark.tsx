import { cn } from '@docscn/ui';

export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'whitespace-nowrap text-2xl font-extrabold tracking-[-0.03em]',
        className,
      )}
    >
      doc<span className="marked px-1 pb-0.5">scn</span>
    </span>
  );
}

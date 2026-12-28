import type { ReactNode } from 'react';
import { cn } from '@docscn/ui';

export function AppPageHeader({
  actions,
  className,
  description,
  title,
}: {
  actions?: ReactNode;
  className?: string;
  description?: ReactNode;
  title: ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex flex-col justify-between gap-5 md:flex-row md:items-end',
        className,
      )}
    >
      <div>
        <h1 className="text-4xl font-extrabold leading-[1.05] tracking-[-0.04em] md:text-5xl">
          {title}
        </h1>
        {description ? (
          <p className="mt-3 max-w-2xl text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-col gap-2 sm:flex-row">{actions}</div>
      ) : null}
    </div>
  );
}

'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@docscn/ui';
import { authClient } from '../lib/auth-client';

interface UserMenuProps {
  email?: string | null;
  name?: string | null;
}

function getInitials(name?: string | null, email?: string | null) {
  const source = (name ?? email ?? '').trim();
  const parts = source.split(/\s+/).filter(Boolean);

  if (parts.length >= 2) {
    return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  }

  return (source.charAt(0) || 'U').toUpperCase();
}

export function UserMenu({ email, name }: UserMenuProps) {
  const router = useRouter();
  const detailsRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    function close() {
      if (detailsRef.current) {
        detailsRef.current.open = false;
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && detailsRef.current?.open) {
        event.preventDefault();
        close();
      }
    }

    function onClickOutside(event: MouseEvent) {
      if (
        detailsRef.current?.open &&
        !detailsRef.current.contains(event.target as Node)
      ) {
        close();
      }
    }

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('click', onClickOutside, true);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('click', onClickOutside, true);
    };
  }, []);

  return (
    <details ref={detailsRef} className="group relative">
      <summary
        aria-label="Account menu"
        className="grid h-10 w-10 cursor-pointer list-none place-items-center bg-foreground text-sm font-bold text-background [&::-webkit-details-marker]:hidden"
      >
        {getInitials(name, email)}
      </summary>
      <div className="app-popover absolute right-0 top-12 z-50 w-56 overflow-hidden p-1 text-popover-foreground">
        <div className="px-3 py-2">
          <p className="truncate text-sm font-medium">{name ?? 'Signed in'}</p>
          {email ? (
            <p className="truncate text-xs text-muted-foreground">{email}</p>
          ) : null}
        </div>
        <div className="my-1 h-px bg-border" />
        <Link
          className="block px-3 py-2 text-sm font-medium hover:bg-accent"
          href="/dashboard"
        >
          Dashboard
        </Link>
        <Link
          className="block px-3 py-2 text-sm font-medium hover:bg-accent"
          href="/inbox"
        >
          Inbox
        </Link>
        <Link
          className="block px-3 py-2 text-sm font-medium hover:bg-accent"
          href="/settings"
        >
          Settings
        </Link>
        <Button
          className="h-auto w-full justify-start px-3 py-2 text-sm font-medium"
          onClick={() =>
            authClient.signOut({
              fetchOptions: {
                onSuccess: () => {
                  router.push('/');
                  router.refresh();
                },
              },
            })
          }
          variant="ghost"
        >
          Sign out
        </Button>
      </div>
    </details>
  );
}

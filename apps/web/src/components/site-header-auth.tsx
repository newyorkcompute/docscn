'use client';

import Link from 'next/link';
import { Button } from '@docscn/ui';
import { authClient } from '../lib/auth-client';
import { NotificationBell } from './notification-bell';
import { UserMenu } from './user-menu';

function SiteHeaderAuthFallback() {
  return (
    <Button aria-hidden className="invisible" size="sm" variant="outline">
      Sign in
    </Button>
  );
}

export function SiteHeaderAuth() {
  const { data: session, isPending } = authClient.useSession();

  if (isPending) {
    return <SiteHeaderAuthFallback />;
  }

  if (session) {
    return (
      <>
        <Button
          asChild
          className="px-2 text-[0.9375rem] font-semibold"
          size="sm"
          variant="ghost"
        >
          <Link href="/dashboard">Pages</Link>
        </Button>
        <NotificationBell />
        <UserMenu email={session.user.email} name={session.user.name} />
      </>
    );
  }

  return (
    <Button asChild size="sm" variant="outline">
      <Link href="/sign-in">Sign in</Link>
    </Button>
  );
}

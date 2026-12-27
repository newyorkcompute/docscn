'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell } from 'lucide-react';
import { Button } from '@docscn/ui';

const refreshIntervalMs = 60_000;
export const notificationsReadEvent = 'docscn:notifications-read';

export function NotificationBell() {
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    let isActive = true;

    async function refresh() {
      if (document.visibilityState !== 'visible') {
        return;
      }

      const response = await fetch('/api/notifications?limit=0').catch(
        () => undefined,
      );

      if (response?.ok && isActive) {
        const payload = (await response.json()) as { unreadCount: number };
        setUnreadCount(payload.unreadCount);
      }
    }

    void refresh();
    const interval = window.setInterval(refresh, refreshIntervalMs);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener(notificationsReadEvent, refresh);

    return () => {
      isActive = false;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener(notificationsReadEvent, refresh);
    };
  }, []);

  return (
    <Button
      asChild
      className="relative h-10 w-10 px-0"
      size="sm"
      variant="ghost"
    >
      <Link
        aria-label={
          unreadCount ? `Inbox, ${unreadCount} unread` : 'Inbox, nothing unread'
        }
        href="/inbox"
      >
        <Bell className="h-5 w-5" />
        {unreadCount ? (
          <span className="marked absolute right-0 top-0 grid h-[1.125rem] min-w-[1.125rem] place-items-center px-1 text-[0.6875rem] font-bold leading-none">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        ) : null}
      </Link>
    </Button>
  );
}

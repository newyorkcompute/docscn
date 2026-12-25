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
    <Button asChild className="relative px-2" size="sm" variant="outline">
      <Link
        aria-label={
          unreadCount ? `Inbox, ${unreadCount} unread` : 'Inbox, nothing unread'
        }
        href="/inbox"
      >
        <Bell className="h-4 w-4" />
        {unreadCount ? (
          <span className="absolute -right-1.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        ) : null}
      </Link>
    </Button>
  );
}

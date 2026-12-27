'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AtSign,
  Bot,
  GitCommitHorizontal,
  MessageSquareText,
  type LucideIcon,
} from 'lucide-react';
import type { Notification, NotificationType } from '@docscn/sdk';
import { Button, Card, Shell, cn } from '@docscn/ui';
import {
  describeNotification,
  getNotificationPath,
} from '../lib/notification-content';
import { AppPageHeader } from './app-page-header';
import { notificationsReadEvent } from './notification-bell';

const icons: Record<NotificationType, LucideIcon> = {
  mention: AtSign,
  comment: MessageSquareText,
  reply: MessageSquareText,
  revision: GitCommitHorizontal,
  'handoff-done': Bot,
  'handoff-failed': Bot,
};

function markRead(body: { ids: string[] } | { all: true }) {
  return fetch('/api/notifications/read', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    // Opening a notification leaves the page while this is sent.
    keepalive: true,
  });
}

export function InboxClient({
  notifications,
}: {
  notifications: Notification[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const hasUnread = notifications.some((notification) => !notification.readAt);

  async function markAllRead() {
    setError(undefined);
    const response = await markRead({ all: true }).catch(() => undefined);

    if (!response?.ok) {
      setError('Could not mark your notifications as read. Try again.');
      return;
    }

    window.dispatchEvent(new Event(notificationsReadEvent));
    router.refresh();
  }

  return (
    <Shell className="space-y-6 py-10">
      <AppPageHeader
        actions={
          hasUnread ? (
            <Button type="button" variant="outline" onClick={markAllRead}>
              Mark all as read
            </Button>
          ) : null
        }
        description="Comments, mentions, and agent updates on pages you own or review."
        title="Inbox"
      />
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {notifications.length ? (
        <div className="divide-y divide-border border-y border-b-border border-t-2 border-t-foreground">
          {notifications.map((notification) => {
            const Icon = icons[notification.type];

            return (
              // A full page load, so the artifact opens at the linked thread.
              <a
                className={cn(
                  'flex gap-4 py-4 hover:bg-secondary sm:px-2',
                  notification.readAt && 'text-muted-foreground',
                )}
                href={getNotificationPath(
                  notification.artifact.slug,
                  notification.threadId,
                )}
                key={notification.id}
                onClick={() => {
                  if (!notification.readAt) {
                    void markRead({ ids: [notification.id] }).catch(
                      () => undefined,
                    );
                  }
                }}
              >
                <span
                  className={cn(
                    'grid h-8 w-8 shrink-0 place-items-center',
                    notification.readAt ? 'bg-secondary' : 'marked',
                  )}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold leading-6">
                    {notification.readAt ? null : (
                      <span className="sr-only">Unread: </span>
                    )}
                    {describeNotification({
                      type: notification.type,
                      actorName: notification.actor.name,
                      artifactTitle: notification.artifact.title,
                    })}
                  </span>
                  {notification.excerpt ? (
                    <span className="mt-1 line-clamp-2 block text-sm leading-6 text-muted-foreground">
                      {notification.excerpt}
                    </span>
                  ) : null}
                </span>
                <time
                  className="shrink-0 text-sm leading-6 text-muted-foreground"
                  dateTime={notification.createdAt}
                  suppressHydrationWarning
                >
                  {new Date(notification.createdAt).toLocaleDateString(
                    undefined,
                    { month: 'short', day: 'numeric' },
                  )}
                </time>
              </a>
            );
          })}
        </div>
      ) : (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          Nothing here yet. You will see comments on your artifacts, replies,
          mentions, and agent updates.
        </Card>
      )}
    </Shell>
  );
}

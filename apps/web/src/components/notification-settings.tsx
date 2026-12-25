'use client';

import { useState } from 'react';
import type { NotificationPreferences } from '@docscn/sdk';
import { Card } from '@docscn/ui';

export function NotificationSettings({
  canSendEmail,
  preferences,
}: {
  canSendEmail: boolean;
  preferences: NotificationPreferences;
}) {
  const [emailEnabled, setEmailEnabled] = useState(preferences.emailEnabled);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string>();

  async function save(nextValue: boolean) {
    setIsSaving(true);
    setError(undefined);
    setEmailEnabled(nextValue);

    const response = await fetch('/api/notifications/preferences', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emailEnabled: nextValue }),
    }).catch(() => undefined);

    if (!response?.ok) {
      setEmailEnabled(!nextValue);
      setError('Could not save this setting. Try again.');
    }

    setIsSaving(false);
  }

  return (
    <Card className="p-6">
      <h2 className="font-display text-lg font-semibold tracking-tight">
        Notifications
      </h2>
      <label className="mt-4 flex items-start gap-3 text-sm">
        <input
          checked={emailEnabled}
          className="mt-1 h-4 w-4 rounded border-border accent-primary"
          disabled={isSaving}
          type="checkbox"
          onChange={(event) => save(event.currentTarget.checked)}
        />
        <span>
          <span className="font-medium">Email me about new notifications</span>
          <span className="mt-1 block leading-6 text-muted-foreground">
            {canSendEmail
              ? 'Comments, replies, mentions, and agent updates. Emails go to your verified address.'
              : 'This server cannot send email yet, so notifications only appear in your inbox.'}
          </span>
        </span>
      </label>
      {error ? <p className="mt-3 text-sm text-destructive">{error}</p> : null}
    </Card>
  );
}

'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ConnectedApp } from '@docscn/db';
import { Button, Card } from '@docscn/ui';
import { CopyCommandButton } from './copy-command-button';

export function ConnectedApps({
  apps,
  mcpUrl,
}: {
  apps: ConnectedApp[];
  mcpUrl: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function disconnect(id: string) {
    setError(null);
    const response = await fetch(`/api/connected-apps/${id}`, {
      method: 'DELETE',
    }).catch(() => undefined);

    if (!response?.ok) {
      setError('Could not disconnect the app. Try again.');
      return;
    }

    router.refresh();
  }

  return (
    <Card className="p-6">
      <h2 className="font-display text-lg font-semibold tracking-tight">
        Connected apps
      </h2>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
        Add this address to any app that supports MCP servers, such as Cursor or
        Claude, to publish and revise pages from there.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
        <code className="app-code-panel block overflow-x-auto rounded-md p-3 text-xs text-foreground">
          {mcpUrl}
        </code>
        <CopyCommandButton command={mcpUrl} label="Copy address" />
      </div>

      {error ? (
        <p
          className="mt-4 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      {apps.length ? (
        <ul className="mt-5 grid gap-3 text-sm">
          {apps.map((app) => (
            <li
              className="flex items-center justify-between gap-4 border-t border-border pt-3"
              key={app.id}
            >
              <div>
                <p className="break-words font-medium">{app.name}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Connected {new Date(app.connectedAt).toLocaleDateString()}
                </p>
              </div>
              <Button
                aria-label={`Disconnect ${app.name}`}
                onClick={() => disconnect(app.id)}
                size="sm"
                variant="outline"
              >
                Disconnect
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}

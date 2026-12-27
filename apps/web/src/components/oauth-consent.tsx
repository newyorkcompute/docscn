'use client';

import { useState } from 'react';
import { Button, Card } from '@docscn/ui';
import { authClient } from '../lib/auth-client';

interface OAuthConsentProps {
  /** Set when the app proved that it belongs to this website. */
  clientHost?: string;
  clientName: string;
  email: string;
  redirectHost: string;
}

const loopbackHost = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export function OAuthConsent({
  clientHost,
  clientName,
  email,
  redirectHost,
}: OAuthConsentProps) {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isLocalApp = loopbackHost.test(redirectHost);

  async function answer(accept: boolean) {
    setError(null);
    setIsPending(true);

    try {
      // On success the browser is already on its way back to the app.
      const result = await authClient.oauth2.consent({ accept });

      if (!result.error) {
        return;
      }
    } catch {
      // Shown below.
    }

    setIsPending(false);
    setError(
      'Could not connect the app. This page may have expired, so go back to your app and try again.',
    );
  }

  return (
    <Card className="mx-auto max-w-xl p-8">
      <p className="text-sm font-medium text-primary">Connect an app</p>
      <h1 className="mt-3 break-words font-display text-2xl font-semibold tracking-tight">
        Let {clientName} use your docscn account?
      </h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        You are signed in as {email}. {clientName} will be able to:
      </p>
      <ul className="mt-3 grid list-disc gap-1 pl-5 text-sm leading-6">
        <li>See your pages, including private ones, and their comments</li>
        <li>Publish and revise pages, and change who can open them</li>
        <li>Comment for you as an agent</li>
      </ul>

      <dl className="app-code-panel mt-6 grid gap-3 rounded-xl p-4 text-sm">
        {clientHost ? (
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">App from</dt>
            <dd className="break-all font-mono">{clientHost}</dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Sends you to</dt>
          <dd className="break-all font-mono">{redirectHost}</dd>
        </div>
      </dl>
      <p className="mt-4 text-sm leading-6 text-muted-foreground">
        {isLocalApp
          ? 'This app runs on your computer, and docscn cannot check its name. Only continue if you just started connecting it.'
          : 'Only continue if you started this and trust that address.'}{' '}
        You can disconnect it in Settings at any time.
      </p>

      {error ? (
        <p
          className="mt-5 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Button
          disabled={isPending}
          onClick={() => answer(false)}
          type="button"
          variant="outline"
        >
          Cancel
        </Button>
        <Button disabled={isPending} onClick={() => answer(true)} type="button">
          {isPending ? 'Connecting...' : 'Connect'}
        </Button>
      </div>
    </Card>
  );
}

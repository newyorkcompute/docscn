'use client';

import { useState } from 'react';
import { Button } from '@docscn/ui';
import { authClient } from '../lib/auth-client';
import type { SocialProvider, SocialProviderId } from '../lib/social-sign-in';

function ProviderIcon({ id }: { id: SocialProviderId }) {
  if (id === 'github') {
    return (
      <svg aria-hidden="true" className="size-4" viewBox="0 0 16 16">
        <path
          d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"
          fill="currentColor"
        />
      </svg>
    );
  }

  return (
    <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1Z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09a6.6 6.6 0 0 1 0-4.18V7.07H2.18a11 11 0 0 0 0 9.86l3.66-2.84Z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A11 11 0 0 0 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38Z"
        fill="#EA4335"
      />
    </svg>
  );
}

interface SocialProviderButtonProps {
  action: 'sign-in' | 'connect';
  callbackURL: string;
  errorCallbackURL: string;
  provider: SocialProvider;
}

export function SocialProviderButton({
  action,
  callbackURL,
  errorCallbackURL,
  provider,
}: SocialProviderButtonProps) {
  const [state, setState] = useState<'idle' | 'pending' | 'failed'>('idle');

  async function start() {
    setState('pending');

    const input = { provider: provider.id, callbackURL, errorCallbackURL };

    try {
      const { error } =
        action === 'connect'
          ? await authClient.linkSocial(input)
          : await authClient.signIn.social(input);
      // On success the browser is already on its way to the provider.
      if (error) {
        setState('failed');
      }
    } catch {
      setState('failed');
    }
  }

  return (
    <div className="grid gap-2">
      <Button
        className="gap-2"
        disabled={state === 'pending'}
        onClick={start}
        size={action === 'connect' ? 'sm' : undefined}
        type="button"
        variant="outline"
      >
        <ProviderIcon id={provider.id} />
        {action === 'connect'
          ? `Connect ${provider.name}`
          : `Continue with ${provider.name}`}
      </Button>
      {state === 'failed' ? (
        <p className="text-sm text-destructive" role="alert">
          Could not reach {provider.name}. Try again later.
        </p>
      ) : null}
    </div>
  );
}

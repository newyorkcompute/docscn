'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@docscn/ui';
import { authClient } from '../lib/auth-client';

export function VerifyEmailForm({ token }: { token: string }) {
  const [state, setState] = useState<'idle' | 'pending' | 'done' | 'failed'>(
    'idle',
  );

  async function verify() {
    setState('pending');
    const { error } = await authClient.verifyEmail({ query: { token } });
    setState(error ? 'failed' : 'done');
  }

  if (state === 'done') {
    return (
      <div className="mt-6">
        <p className="text-sm text-primary" role="status">
          Email verified.
        </p>
        <Button asChild className="mt-4">
          <Link href="/dashboard">Open dashboard</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="mt-6">
      {state === 'failed' ? (
        <p className="mb-4 text-sm text-destructive" role="alert">
          This link is invalid or has expired. Send a new one from{' '}
          <Link className="underline" href="/settings">
            settings
          </Link>
          .
        </p>
      ) : null}
      <Button disabled={state === 'pending'} onClick={verify}>
        Verify email
      </Button>
    </div>
  );
}

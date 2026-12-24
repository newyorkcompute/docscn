'use client';

import { useState } from 'react';
import { Button } from '@docscn/ui';
import { authClient } from '../lib/auth-client';

export function ResendVerificationButton({ email }: { email: string }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>(
    'idle',
  );

  async function send() {
    setState('sending');
    const { error } = await authClient.sendVerificationEmail({ email });
    setState(error ? 'failed' : 'sent');
  }

  return (
    <div className="flex shrink-0 items-center gap-3">
      {state === 'failed' ? (
        <span className="text-destructive" role="alert">
          Could not send the email. Try again later.
        </span>
      ) : null}
      <Button
        disabled={state === 'sending' || state === 'sent'}
        size="sm"
        variant="outline"
        onClick={send}
      >
        {state === 'sent' ? 'Email sent' : 'Send verification email'}
      </Button>
    </div>
  );
}

'use client';

import { type FormEvent, useState } from 'react';
import { Button } from '@docscn/ui';
import { authClient } from '../lib/auth-client';

export function ForgotPasswordForm() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    setState('sending');

    const { error: requestError } = await authClient.requestPasswordReset({
      email,
    });

    if (requestError) {
      setError(
        requestError.status === 429
          ? 'Too many requests. Wait a minute and try again.'
          : 'Could not send the email. Try again later.',
      );
      setState('idle');
      return;
    }

    setState('sent');
  }

  if (state === 'sent') {
    return (
      <p className="mt-3 text-sm leading-6 text-muted-foreground" role="status">
        If {email} has an account, a reset link is on its way. It expires in 1
        hour.
      </p>
    );
  }

  return (
    <>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        Enter your account email and we will send you a link to choose a new
        password.
      </p>
      <form className="mt-8 grid gap-4" onSubmit={onSubmit}>
        <label className="grid gap-2 text-sm">
          Email
          <input
            autoComplete="email"
            className="app-field rounded-md px-3 py-2 text-foreground"
            onChange={(event) => setEmail(event.target.value)}
            required
            type="email"
            value={email}
          />
        </label>
        {error ? (
          <p
            className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
            role="alert"
          >
            {error}
          </p>
        ) : null}
        <Button disabled={state === 'sending'} type="submit">
          {state === 'sending' ? 'Sending...' : 'Send reset link'}
        </Button>
      </form>
    </>
  );
}

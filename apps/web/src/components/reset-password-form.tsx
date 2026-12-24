'use client';

import { type FormEvent, useState } from 'react';
import Link from 'next/link';
import { Button } from '@docscn/ui';
import { authClient } from '../lib/auth-client';

export function ResetPasswordForm({ token }: { token: string }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [state, setState] = useState<'idle' | 'saving' | 'done' | 'expired'>(
    'idle',
  );

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    setState('saving');

    const { error: resetError } = await authClient.resetPassword({
      newPassword: password,
      token,
    });

    if (!resetError) {
      setState('done');
    } else if (resetError.code === 'INVALID_TOKEN') {
      setState('expired');
    } else {
      setError(resetError.message ?? 'Could not change your password.');
      setState('idle');
    }
  }

  if (state === 'done') {
    return (
      <>
        <p
          className="mt-3 text-sm leading-6 text-muted-foreground"
          role="status"
        >
          Your password is changed. Sign in with it to continue.
        </p>
        <Button asChild className="mt-6">
          <Link href="/sign-in">Sign in</Link>
        </Button>
      </>
    );
  }

  if (state === 'expired') {
    return <InvalidResetLink />;
  }

  return (
    <>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        This signs you out everywhere and revokes your API keys, so the CLI and
        any agents need to log in again.
      </p>
      <form className="mt-8 grid gap-4" onSubmit={onSubmit}>
        <label className="grid gap-2 text-sm">
          New password
          <input
            autoComplete="new-password"
            className="app-field rounded-md px-3 py-2 text-foreground"
            maxLength={128}
            minLength={8}
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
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
        <Button disabled={state === 'saving'} type="submit">
          {state === 'saving' ? 'Saving...' : 'Change password'}
        </Button>
      </form>
    </>
  );
}

export function InvalidResetLink() {
  return (
    <>
      <p className="mt-3 text-sm leading-6 text-muted-foreground" role="alert">
        This link is invalid or has expired.
      </p>
      <Button asChild className="mt-6">
        <Link href="/forgot-password">Send a new link</Link>
      </Button>
    </>
  );
}

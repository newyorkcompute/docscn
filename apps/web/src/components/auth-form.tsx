'use client';

import { type FormEvent, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, Card, Shell } from '@docscn/ui';
import { authClient } from '../lib/auth-client';
import { sanitizeCallbackUrl } from '../lib/safe-callback-url';
import {
  getSocialSignInErrorMessage,
  type SocialProvider,
} from '../lib/social-sign-in';
import { SocialProviderButton } from './social-provider-button';

interface AuthFormProps {
  /** Set while an app connects: the request to continue with after sign-in. */
  appRequest?: string;
  callbackURL?: string;
  mode: 'sign-in' | 'sign-up';
  socialError?: string;
  socialProviders: SocialProvider[];
}

export function AuthForm({
  appRequest,
  callbackURL: callbackURLProp,
  mode,
  socialError,
  socialProviders,
}: AuthFormProps) {
  const callbackURL = sanitizeCallbackUrl(callbackURLProp);
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(
    getSocialSignInErrorMessage(socialError) ?? null,
  );
  const [isPending, setIsPending] = useState(false);
  const isSignUp = mode === 'sign-up';
  const linkQuery = appRequest
    ? `?${appRequest}`
    : callbackURLProp
      ? `?callbackURL=${encodeURIComponent(callbackURL)}`
      : '';

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsPending(true);

    const callbacks = {
      onSuccess: () => {
        // Better Auth's client is already on its way to the app's next step.
        if (appRequest) {
          return;
        }

        router.push(callbackURL);
        router.refresh();
      },
      onError: (ctx: { error: { message?: string } }) => {
        setError(ctx.error.message ?? 'Authentication failed.');
      },
    };

    try {
      if (isSignUp) {
        await authClient.signUp.email(
          {
            email,
            password,
            name,
            callbackURL,
          },
          callbacks,
        );
      } else {
        await authClient.signIn.email(
          {
            email,
            password,
            callbackURL,
          },
          callbacks,
        );
      }
    } catch {
      setError('Authentication failed.');
    } finally {
      setIsPending(false);
    }
  }

  return (
    <Shell className="py-16">
      <Card className="mx-auto max-w-md p-8">
        <h1 className="font-display text-2xl font-semibold tracking-tight">
          {isSignUp ? 'Create your docscn account' : 'Sign in to docscn'}
        </h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          {appRequest
            ? 'Then you can connect your app.'
            : 'Publish pages, collect feedback, and open what people share with you.'}
        </p>

        {socialProviders.length ? (
          <>
            <div className="mt-8 grid gap-3">
              {socialProviders.map((provider) => (
                <SocialProviderButton
                  action="sign-in"
                  callbackURL={callbackURL}
                  errorCallbackURL={`/sign-in?callbackURL=${encodeURIComponent(callbackURL)}`}
                  key={provider.id}
                  provider={provider}
                />
              ))}
            </div>
            <div className="mt-6 flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              or use your email
              <span className="h-px flex-1 bg-border" />
            </div>
          </>
        ) : null}

        <form className="mt-8 grid gap-4" onSubmit={onSubmit}>
          {isSignUp ? (
            <label className="grid gap-2 text-sm">
              Name
              <input
                className="app-field rounded-md px-3 py-2 text-foreground"
                minLength={2}
                onChange={(event) => setName(event.target.value)}
                required
                value={name}
              />
            </label>
          ) : null}
          <label className="grid gap-2 text-sm">
            Email
            <input
              className="app-field rounded-md px-3 py-2 text-foreground"
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </label>
          <label className="grid gap-2 text-sm">
            Password
            <input
              className="app-field rounded-md px-3 py-2 text-foreground"
              minLength={8}
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
          </label>
          {isSignUp ? null : (
            <Link
              className="justify-self-start text-sm text-primary hover:underline"
              href="/forgot-password"
            >
              Forgot password?
            </Link>
          )}

          {error ? (
            <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </p>
          ) : null}

          <Button disabled={isPending} type="submit">
            {isPending ? 'Working...' : isSignUp ? 'Create account' : 'Sign in'}
          </Button>
        </form>

        <p className="mt-6 text-sm text-muted-foreground">
          {isSignUp ? 'Already have an account?' : 'New to docscn?'}{' '}
          <Link
            className="text-primary hover:underline"
            href={`${isSignUp ? '/sign-in' : '/sign-up'}${linkQuery}`}
          >
            {isSignUp ? 'Sign in' : 'Create account'}
          </Link>
        </p>
      </Card>
    </Shell>
  );
}

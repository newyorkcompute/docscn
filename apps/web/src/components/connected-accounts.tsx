import { Card } from '@docscn/ui';
import {
  getSocialSignInErrorMessage,
  type SocialProvider,
} from '../lib/social-sign-in';
import { SocialProviderButton } from './social-provider-button';

export function ConnectedAccounts({
  connectedProviderIds,
  error,
  providers,
}: {
  connectedProviderIds: string[];
  error?: string;
  providers: SocialProvider[];
}) {
  if (!providers.length) {
    return null;
  }

  const errorMessage = getSocialSignInErrorMessage(error);

  return (
    <Card className="p-6">
      <h2 className="font-display text-lg font-semibold tracking-tight">
        Connected accounts
      </h2>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
        Connect an account that uses the same email to sign in with it. This
        also verifies your email.
      </p>
      {errorMessage ? (
        <p
          className="mt-4 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
          role="alert"
        >
          {errorMessage}
        </p>
      ) : null}
      <div className="mt-4 grid gap-3 text-sm">
        {providers.map((provider) => (
          <div
            className="flex items-center justify-between gap-4"
            key={provider.id}
          >
            <span className="font-medium">{provider.name}</span>
            {connectedProviderIds.includes(provider.id) ? (
              <span className="text-muted-foreground">Connected</span>
            ) : (
              <SocialProviderButton
                action="connect"
                callbackURL="/settings"
                errorCallbackURL="/settings"
                provider={provider}
              />
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}

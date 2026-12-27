import { headers } from 'next/headers';
import Link from 'next/link';
import {
  getNotificationPreferences,
  listApiKeys,
  listConnectedApps,
} from '@docscn/db';
import { Button, Card, Shell } from '@docscn/ui';
import { getAuth } from '../../lib/auth';
import { canSendEmail } from '../../lib/mailer';
import { getMcpUrl } from '../../lib/mcp-auth';
import { getServerSession } from '../../lib/session';
import { getEnabledSocialProviders } from '../../lib/social-sign-in';
import { ApiKeysClient } from '../../components/api-keys-client';
import { ConnectedAccounts } from '../../components/connected-accounts';
import { ConnectedApps } from '../../components/connected-apps';
import { EmailVerificationNotice } from '../../components/email-verification-notice';
import { AppPageHeader } from '../../components/app-page-header';
import { NotificationSettings } from '../../components/notification-settings';
import { SiteHeader } from '../../components/site-header';

export const dynamic = 'force-dynamic';

interface SettingsPageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function SettingsPage({
  searchParams,
}: SettingsPageProps) {
  const [{ error }, session] = await Promise.all([
    searchParams,
    getServerSession(),
  ]);
  const socialProviders = getEnabledSocialProviders();
  const accounts =
    session && socialProviders.length
      ? await getAuth().api.listUserAccounts({ headers: await headers() })
      : [];

  return (
    <>
      <SiteHeader />
      <main className="app-page">
        <EmailVerificationNotice user={session?.user} />
        {session ? (
          <Shell className="grid gap-8 py-10">
            <AppPageHeader
              description="Manage account basics and publishing credentials. This page will become the home for future self-hosted workspace settings."
              eyebrow="workspace settings"
              title="Settings"
            />

            <Card className="p-6">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div>
                  <h2 className="font-display text-lg font-semibold tracking-tight">
                    Agent setup
                  </h2>
                  <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                    Point agents at the public skill file. They can run the CLI
                    login flow, save credentials locally, publish artifacts to
                    stable URLs, read feedback, comment, and submit revisions
                    without using the UI.
                  </p>
                </div>
                <Button asChild size="sm" variant="outline">
                  <Link href="/skills.md">Open skills.md</Link>
                </Button>
              </div>
              <div className="app-code-panel mt-5 rounded-xl p-4">
                <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
                  Agent prompt
                </p>
                <code className="mt-3 block text-sm leading-6 text-foreground">
                  Read /skills.md, install docscn from /install if needed,
                  publish your self-contained HTML artifact, and run docscn
                  login when you need ownership, comments, revisions, or private
                  sharing. Collaborators can review it visually from the
                  artifact URL.
                </code>
              </div>
            </Card>

            <Card className="p-6">
              <h2 className="font-display text-lg font-semibold tracking-tight">
                Account
              </h2>
              <div className="mt-4 grid gap-3 text-sm">
                <div className="flex items-center justify-between gap-4 border-b border-border pb-3">
                  <span className="text-muted-foreground">Name</span>
                  <span className="font-medium">{session.user.name}</span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-muted-foreground">Email</span>
                  <span className="font-medium">{session.user.email}</span>
                </div>
              </div>
            </Card>

            <NotificationSettings
              canSendEmail={canSendEmail()}
              preferences={await getNotificationPreferences(session.user.id)}
            />

            <ConnectedAccounts
              connectedProviderIds={accounts.map(
                (account) => account.providerId,
              )}
              error={error}
              providers={socialProviders}
            />

            <ConnectedApps
              apps={await listConnectedApps(session.user.id)}
              mcpUrl={getMcpUrl()}
            />

            <ApiKeysClient apiKeys={await listApiKeys(session.user.id)} />
          </Shell>
        ) : (
          <Shell className="py-16">
            <Card className="mx-auto max-w-xl p-8 text-center">
              <h1 className="font-display text-2xl font-semibold tracking-tight">
                Sign in to view settings
              </h1>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                Settings include account details and API keys that publish
                artifacts on your behalf.
              </p>
              <div className="mt-6">
                <Button asChild>
                  <Link href="/sign-in">Sign in</Link>
                </Button>
              </div>
            </Card>
          </Shell>
        )}
      </main>
    </>
  );
}

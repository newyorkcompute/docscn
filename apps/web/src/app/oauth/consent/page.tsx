import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Card, Shell } from '@docscn/ui';
import { OAuthConsent } from '../../../components/oauth-consent';
import { SiteHeader } from '../../../components/site-header';
import { getAuth } from '../../../lib/auth';
import { withClientIp } from '../../../lib/rate-limit';
import { getServerSession } from '../../../lib/session';

interface ConsentPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function getHost(url: unknown) {
  return typeof url === 'string' && URL.canParse(url)
    ? new URL(url).host
    : undefined;
}

async function findClientName(clientId: unknown) {
  if (typeof clientId !== 'string') {
    return undefined;
  }

  const request = new Request(
    new URL(
      `/api/auth/oauth2/public-client?client_id=${encodeURIComponent(clientId)}`,
      'http://localhost',
    ),
    { headers: await headers() },
  );
  const response = await getAuth().handler(
    new Request(request, { headers: withClientIp(request) }),
  );
  const client = response.ok
    ? ((await response.json()) as { client_name?: string })
    : undefined;

  return client && (client.client_name || 'An unnamed app');
}

export default async function ConsentPage({ searchParams }: ConsentPageProps) {
  const [query, session] = await Promise.all([
    searchParams,
    getServerSession(),
  ]);

  if (!session) {
    redirect('/sign-in');
  }

  const clientName = await findClientName(query.client_id);
  const redirectHost = getHost(query.redirect_uri);

  return (
    <>
      <SiteHeader />
      <main className="app-page">
        <Shell className="py-16">
          {clientName && redirectHost && query.sig ? (
            <OAuthConsent
              clientHost={getHost(query.client_id)}
              clientName={clientName}
              email={session.user.email}
              redirectHost={redirectHost}
            />
          ) : (
            <Card className="mx-auto max-w-xl p-8 text-center">
              <h1 className="text-2xl font-bold tracking-tight">
                This link does not work
              </h1>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                Go back to your app and connect docscn again.
              </p>
            </Card>
          )}
        </Shell>
      </main>
    </>
  );
}

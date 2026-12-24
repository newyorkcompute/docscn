import { listWorkspaceArtifacts } from '@docscn/db';
import { exampleArtifacts } from '../../lib/example-artifacts';
import { getVerifiedEmail } from '../../lib/email-verification';
import { getServerSession } from '../../lib/session';
import { getRequestOrigin } from '../../lib/request-origin';
import { EmailVerificationNotice } from '../../components/email-verification-notice';
import { DashboardClient } from '../../components/dashboard-client';
import { SiteHeader } from '../../components/site-header';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const session = await getServerSession();
  const origin = await getRequestOrigin();

  return (
    <>
      <SiteHeader />
      <main className="app-page">
        <EmailVerificationNotice user={session?.user} />
        <DashboardClient
          artifacts={
            session
              ? await listWorkspaceArtifacts({
                  userId: session.user.id,
                  email: getVerifiedEmail(session.user),
                })
              : []
          }
          examples={exampleArtifacts}
          isAuthenticated={Boolean(session)}
          origin={origin}
        />
      </main>
    </>
  );
}

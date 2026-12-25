import { redirect } from 'next/navigation';
import { listNotifications } from '@docscn/db';
import { InboxClient } from '../../components/inbox-client';
import { SiteHeader } from '../../components/site-header';
import { getVerifiedEmail } from '../../lib/email-verification';
import { getServerSession } from '../../lib/session';

export const dynamic = 'force-dynamic';

export default async function InboxPage() {
  const session = await getServerSession();

  if (!session) {
    redirect('/sign-in?callbackURL=/inbox');
  }

  return (
    <>
      <SiteHeader />
      <main className="app-page">
        <InboxClient
          notifications={await listNotifications({
            userId: session.user.id,
            verifiedEmail: getVerifiedEmail(session.user),
          })}
        />
      </main>
    </>
  );
}

import Link from 'next/link';
import { Button, Card, Shell } from '@docscn/ui';
import { SiteHeader } from '../../components/site-header';
import { VerifyEmailForm } from '../../components/verify-email-form';
import { getServerSession } from '../../lib/session';
import { readVerificationTokenEmail } from '../../lib/verification-token';

interface VerifyEmailPageProps {
  searchParams: Promise<{ token?: string }>;
}

export default async function VerifyEmailPage({
  searchParams,
}: VerifyEmailPageProps) {
  const [{ token }, session] = await Promise.all([
    searchParams,
    getServerSession(),
  ]);
  const email = readVerificationTokenEmail(token);
  // Someone else may have signed up with this address. Only the signed-in
  // account holder can confirm, so opening a stray email never verifies them.
  const isAccountHolder =
    Boolean(email) && session?.user.email.toLowerCase() === email;

  return (
    <>
      <SiteHeader />
      <main className="app-page">
        <Shell className="py-16">
          <Card className="mx-auto max-w-xl p-8 text-center">
            <h1 className="font-display text-2xl font-semibold tracking-tight">
              Verify your email
            </h1>
            {!token || !email ? (
              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                This link is not valid. Send a new one from your settings.
              </p>
            ) : isAccountHolder ? (
              <>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">
                  Confirm that {email} belongs to you.
                </p>
                <VerifyEmailForm token={token} />
              </>
            ) : (
              <>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">
                  Sign in as {email} to finish. If you did not create this
                  account, close this page.
                </p>
                <Button asChild className="mt-6">
                  <Link
                    href={`/sign-in?callbackURL=${encodeURIComponent(`/verify-email?token=${token}`)}`}
                  >
                    Sign in
                  </Link>
                </Button>
              </>
            )}
          </Card>
        </Shell>
      </main>
    </>
  );
}

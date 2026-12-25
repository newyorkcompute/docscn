import Link from 'next/link';
import { Card, Shell } from '@docscn/ui';
import { ForgotPasswordForm } from '../../components/forgot-password-form';
import { SiteHeader } from '../../components/site-header';
import { canSendEmail } from '../../lib/mailer';

// Email settings are read when the page is opened, not when it is built.
export const dynamic = 'force-dynamic';

export default function ForgotPasswordPage() {
  return (
    <>
      <SiteHeader />
      <main className="app-page">
        <Shell className="py-16">
          <Card className="mx-auto max-w-md p-8">
            <h1 className="font-display text-2xl font-semibold tracking-tight">
              Reset your password
            </h1>
            {canSendEmail() ? (
              <ForgotPasswordForm />
            ) : (
              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                Password reset is not available because this server cannot send
                email yet. Ask its operator to set it up.
              </p>
            )}
            <p className="mt-6 text-sm text-muted-foreground">
              <Link className="text-primary hover:underline" href="/sign-in">
                Back to sign in
              </Link>
            </p>
          </Card>
        </Shell>
      </main>
    </>
  );
}

import { Card, Shell } from '@docscn/ui';
import {
  InvalidResetLink,
  ResetPasswordForm,
} from '../../components/reset-password-form';
import { SiteHeader } from '../../components/site-header';

interface ResetPasswordPageProps {
  searchParams: Promise<{ token?: string }>;
}

export default async function ResetPasswordPage({
  searchParams,
}: ResetPasswordPageProps) {
  const { token } = await searchParams;

  return (
    <>
      <SiteHeader />
      <main className="app-page">
        <Shell className="py-16">
          <Card className="mx-auto max-w-md p-8">
            <h1 className="font-display text-2xl font-semibold tracking-tight">
              Choose a new password
            </h1>
            {token ? <ResetPasswordForm token={token} /> : <InvalidResetLink />}
          </Card>
        </Shell>
      </main>
    </>
  );
}

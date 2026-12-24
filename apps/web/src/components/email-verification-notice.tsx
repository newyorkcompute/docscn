import { Card, Shell } from '@docscn/ui';
import { getVerifiedEmail } from '../lib/email-verification';
import { canSendEmail } from '../lib/mailer';
import { ResendVerificationButton } from './resend-verification-button';

export function EmailVerificationNotice({
  user,
}: {
  user?: { email: string; emailVerified: boolean };
}) {
  if (!user || getVerifiedEmail(user)) {
    return null;
  }

  return (
    <Shell className="pt-6">
      <Card className="flex flex-col gap-4 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
        <p className="leading-6">
          <span className="font-medium">Verify {user.email}</span>{' '}
          <span className="text-muted-foreground">
            {canSendEmail()
              ? 'to open private artifacts that people share with you.'
              : 'to open private artifacts that people share with you. This server cannot send email yet, so ask its operator to set it up.'}
          </span>
        </p>
        {canSendEmail() ? (
          <ResendVerificationButton email={user.email} />
        ) : null}
      </Card>
    </Shell>
  );
}

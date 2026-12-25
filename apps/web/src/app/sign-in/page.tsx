import { AuthForm } from '../../components/auth-form';
import { SiteHeader } from '../../components/site-header';
import { sanitizeCallbackUrl } from '../../lib/safe-callback-url';
import { getEnabledSocialProviders } from '../../lib/social-sign-in';

interface SignInPageProps {
  searchParams: Promise<{ callbackURL?: string; error?: string }>;
}

export default async function SignInPage({ searchParams }: SignInPageProps) {
  const { callbackURL, error } = await searchParams;

  return (
    <>
      <SiteHeader />
      <main className="app-page">
        <AuthForm
          callbackURL={sanitizeCallbackUrl(callbackURL)}
          mode="sign-in"
          socialError={error}
          socialProviders={getEnabledSocialProviders()}
        />
      </main>
    </>
  );
}

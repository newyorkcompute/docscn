import { AuthForm } from '../../components/auth-form';
import { SiteHeader } from '../../components/site-header';
import { getAppRequest } from '../../lib/app-request';
import { sanitizeCallbackUrl } from '../../lib/safe-callback-url';
import { getEnabledSocialProviders } from '../../lib/social-sign-in';

interface SignInPageProps {
  searchParams: Promise<
    { callbackURL?: string; error?: string } & Record<
      string,
      string | string[] | undefined
    >
  >;
}

export default async function SignInPage({ searchParams }: SignInPageProps) {
  const query = await searchParams;
  const { callbackURL, error } = query;

  return (
    <>
      <SiteHeader />
      <main className="app-page">
        <AuthForm
          appRequest={getAppRequest(query)}
          callbackURL={sanitizeCallbackUrl(callbackURL)}
          mode="sign-in"
          socialError={error}
          socialProviders={getEnabledSocialProviders()}
        />
      </main>
    </>
  );
}

import { AuthForm } from '../../components/auth-form';
import { SiteHeader } from '../../components/site-header';
import { getAppRequest } from '../../lib/app-request';
import { sanitizeCallbackUrl } from '../../lib/safe-callback-url';
import { getEnabledSocialProviders } from '../../lib/social-sign-in';

interface SignUpPageProps {
  searchParams: Promise<
    { callbackURL?: string } & Record<string, string | string[] | undefined>
  >;
}

export default async function SignUpPage({ searchParams }: SignUpPageProps) {
  const query = await searchParams;
  const { callbackURL } = query;

  return (
    <>
      <SiteHeader />
      <main className="app-page">
        <AuthForm
          appRequest={getAppRequest(query)}
          callbackURL={sanitizeCallbackUrl(callbackURL)}
          mode="sign-up"
          socialProviders={getEnabledSocialProviders()}
        />
      </main>
    </>
  );
}

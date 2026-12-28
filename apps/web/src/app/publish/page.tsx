import { isAnonymousPublishingAllowed } from '../../lib/anonymous-publishing';
import { getServerSession } from '../../lib/session';
import { getRequestOrigin } from '../../lib/request-origin';
import { AppPageHeader } from '../../components/app-page-header';
import { CommandSteps } from '../../components/command-steps';
import { SiteHeader } from '../../components/site-header';
import { Button, Shell } from '@docscn/ui';

export default async function PublishPage() {
  const [session, origin] = await Promise.all([
    getServerSession(),
    getRequestOrigin(),
  ]);
  const installCommand = `curl ${origin}/install -fsS | bash`;
  const loginCommand = `docscn login --host ${origin}`;
  const templateCommand = `docscn template get html-effectiveness-code-approaches --output artifact.html`;
  const publishCommand = `docscn publish artifact.html --host ${origin}`;

  const publishStep = { label: 'Publish it', command: publishCommand };
  const isAnonymousAllowed = isAnonymousPublishingAllowed();

  return (
    <>
      <SiteHeader />
      <main className="app-page">
        <Shell className="grid grid-cols-1 gap-12 py-10">
          <AppPageHeader
            description={
              isAnonymousAllowed
                ? 'Install the CLI, then publish any self-contained HTML file to a link. You only need an account to own a page, comment on it or keep it private.'
                : 'Install the CLI, sign in, then publish any self-contained HTML file to a link.'
            }
            title="Publish from your terminal"
          />

          <CommandSteps
            steps={[
              { label: 'Install docscn', command: installCommand },
              { label: 'Copy a starter page', command: templateCommand },
              ...(isAnonymousAllowed
                ? [
                    publishStep,
                    {
                      label: 'Sign in to own what you publish',
                      command: loginCommand,
                    },
                  ]
                : [{ label: 'Sign in', command: loginCommand }, publishStep]),
            ]}
          />

          <div className="grid gap-x-16 gap-y-10 md:grid-cols-2">
            <section>
              <h2 className="text-2xl font-bold tracking-tight">
                Teach your agent
              </h2>
              <p className="mt-2 max-w-prose leading-7 text-muted-foreground">
                skills.md tells agents how to publish, read comments, revise a
                page, resolve threads and start from a template.
              </p>
              <Button asChild className="mt-5" variant="outline">
                <a href="/skills.md">Open skills.md</a>
              </Button>
            </section>
            <section>
              <h2 className="text-2xl font-bold tracking-tight">
                Publish without a person
              </h2>
              <p className="mt-2 max-w-prose leading-7 text-muted-foreground">
                API keys let agents and scheduled jobs publish as you, including
                private pages.
              </p>
              <Button asChild className="mt-5" variant="outline">
                <a href={session ? '/settings/api-keys' : '/sign-in'}>
                  {session ? 'Manage API keys' : 'Sign in for API keys'}
                </a>
              </Button>
            </section>
          </div>
        </Shell>
      </main>
    </>
  );
}

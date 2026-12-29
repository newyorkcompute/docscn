import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Shell } from '@docscn/ui';
import { isAnonymousPublishingAllowed } from '../lib/anonymous-publishing';
import { GITHUB_REPO_URL } from '../lib/constants';
import { exampleArtifacts } from '../lib/example-artifacts';
import { getGalleryArtifactHref } from '../lib/gallery-artifacts';
import { getRequestOrigin } from '../lib/request-origin';
import { getServerSession } from '../lib/session';
import { CopyCommandButton } from '../components/copy-command-button';
import { HomeComments } from '../components/home-comments';
import { HomeReviewDemo } from '../components/home-review-demo';
import {
  hashingArt,
  pushArt,
  triageArt,
} from '../components/home-template-art';
import { SiteHeader } from '../components/site-header';
import { Wordmark } from '../components/wordmark';

const templates = [
  {
    id: 'html-effectiveness-concept-explainer',
    title: 'Consistent hashing, in one ring',
    art: hashingArt,
  },
  {
    id: 'html-effectiveness-triage-board',
    title: 'Cycle 14 triage',
    art: triageArt,
  },
  {
    id: 'html-effectiveness-flowchart-diagram',
    title: 'What happens when you git push',
    art: pushArt,
  },
];

export default async function Index() {
  const [session, origin] = await Promise.all([
    getServerSession(),
    getRequestOrigin(),
  ]);

  if (session) {
    redirect('/dashboard');
  }

  const installCommand = `curl ${origin}/install -fsS | bash`;
  const ways = [
    {
      name: 'CLI',
      body: 'Publish from a terminal, a script or a coding agent.',
      detail: 'docscn publish report.html',
      href: '/publish',
    },
    {
      name: 'MCP',
      body: 'Give an agent tools to publish, read comments and revise.',
      detail: `${origin}/mcp`,
      href: `${GITHUB_REPO_URL}/blob/main/docs/mcp.md`,
    },
    {
      name: 'API',
      body: 'Do the same from your own code.',
      detail: '/openapi.json',
      href: '/openapi.json',
    },
    {
      name: 'Your server',
      body: 'MIT licensed. Needs Postgres and S3-compatible storage.',
      detail: 'docs/self-hosting.md',
      href: `${GITHUB_REPO_URL}/blob/main/docs/self-hosting.md`,
    },
  ];

  return (
    <>
      <SiteHeader />
      <main>
        <HomeComments>
          <Shell className="flex flex-wrap items-end gap-x-16 gap-y-10 py-14 lg:py-20">
            <h1 className="min-w-0 flex-[99_1_24rem] text-[clamp(2.75rem,6.6vw,5.75rem)] font-extrabold leading-none tracking-[-0.045em]">
              Your agent made a page.{' '}
              <span className="-ml-[0.08em] whitespace-nowrap bg-linear-to-b from-transparent from-21% to-mark to-21% px-[0.08em] pb-[0.04em] dark:text-mark-foreground">
                Mark it up.
              </span>
            </h1>
            <div className="min-w-0 flex-[0_1_26rem]">
              <p className="text-lg leading-7">
                Publish the HTML your agent wrote, comment right on it, and send
                the comments back. The next version lands at the same link.{' '}
                <strong>Try it: select any words on this page.</strong>
              </p>
              <div
                data-no-comments
                className="mt-6 flex items-center gap-2 bg-[#141414] p-1.5 pl-3 text-white dark:bg-secondary"
              >
                <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-[0.8125rem]">
                  {installCommand}
                </code>
                <CopyCommandButton
                  className="h-10 border-mark bg-mark text-mark-foreground hover:bg-mark/85"
                  command={installCommand}
                />
              </div>
              <p className="mt-3 text-[0.9375rem] text-muted-foreground">
                {isAnonymousPublishingAllowed()
                  ? 'No account needed to publish.'
                  : 'Free and open source. Sign in to publish.'}
              </p>
            </div>
          </Shell>

          <section
            aria-label="A page under review"
            className="bg-mark text-mark-foreground"
          >
            <Shell className="py-6 sm:py-12 lg:py-16">
              <HomeReviewDemo />
            </Shell>
          </section>

          <Shell className="grid gap-x-16 gap-y-8 py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:py-24">
            <h2 className="text-4xl font-extrabold leading-[1.04] tracking-[-0.035em] lg:text-5xl">
              Works with whatever your agent already uses
            </h2>
            <ul>
              {ways.map((way) => (
                <li
                  className="flex flex-wrap items-baseline gap-x-6 gap-y-1.5 border-t-2 border-foreground py-5"
                  key={way.name}
                >
                  <h3 className="w-36 shrink-0 text-[1.375rem] font-bold tracking-tight">
                    {way.name}
                  </h3>
                  <p className="flex-[1_1_15rem] leading-6">{way.body}</p>
                  <a
                    className="break-all font-mono text-sm underline underline-offset-4"
                    href={way.href}
                  >
                    {way.detail}
                  </a>
                </li>
              ))}
            </ul>
          </Shell>

          <section className="bg-secondary">
            <Shell className="py-16 lg:py-20">
              <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-3">
                <h2 className="text-4xl font-extrabold leading-[1.04] tracking-[-0.035em] lg:text-5xl">
                  Start from a page that works
                </h2>
                <Link
                  className="font-semibold underline underline-offset-4"
                  href="/templates"
                >
                  All {exampleArtifacts.length} templates
                </Link>
              </div>
              <div className="mt-8 grid gap-x-6 gap-y-8 md:grid-cols-3">
                {templates.map((template) => (
                  <Link
                    className="group"
                    href={getGalleryArtifactHref(template.id)}
                    key={template.id}
                    prefetch={false}
                  >
                    <span className="block border-2 border-[#141414]">
                      {template.art}
                    </span>
                    <span className="mt-3 block text-lg font-bold tracking-tight underline-offset-4 group-hover:underline">
                      {template.title}
                    </span>
                  </Link>
                ))}
              </div>
            </Shell>
          </section>
        </HomeComments>
      </main>
      <footer className="bg-[#141414] text-white">
        <Shell className="flex flex-wrap items-center gap-x-8 gap-y-3 py-9">
          <Wordmark className="text-xl" />
          <Link
            className="underline-offset-4 hover:underline"
            href="/templates"
          >
            Templates
          </Link>
          <Link className="underline-offset-4 hover:underline" href="/publish">
            Guide
          </Link>
          <a
            className="underline-offset-4 hover:underline"
            href={GITHUB_REPO_URL}
          >
            Star on GitHub
          </a>
          <a
            className="underline-offset-4 hover:underline sm:ml-auto"
            href="https://x.com/siddharthkul"
            rel="noopener noreferrer"
            target="_blank"
          >
            Made by siddharthkul
          </a>
        </Shell>
      </footer>
    </>
  );
}

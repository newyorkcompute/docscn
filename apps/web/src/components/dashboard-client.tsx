'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Settings2 } from 'lucide-react';
import {
  getArtifactPath,
  type ArtifactSummary,
  type ArtifactVisibility,
} from '@docscn/sdk';
import type { ExampleArtifactDefinition } from '../lib/example-artifacts';
import { Badge, Button, Shell } from '@docscn/ui';
import { AnonymousClaimSync } from './anonymous-claim-sync';
import { AppPageHeader } from './app-page-header';
import { ArtifactSettingsDialog } from './artifact-settings-dialog';
import { CommandSteps } from './command-steps';
import { ExampleGallery } from './example-gallery';

const FEATURED_STARTER_IDS = [
  'html-effectiveness-code-approaches',
  'html-effectiveness-code-review-pr',
  'html-effectiveness-visual-designs',
  'html-effectiveness-prompt-tuner',
];

const visibilityLabels: Record<ArtifactVisibility, string> = {
  private: 'Private',
  public: 'Public',
  unlisted: 'Anyone with the link',
};

/** Turns a kind such as "incident-report" into "Incident report". */
function formatKind(kind: string) {
  const words = kind.replaceAll('-', ' ');

  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function DashboardClient({
  artifacts,
  examples,
  isAuthenticated,
  origin,
}: {
  artifacts: ArtifactSummary[];
  examples: ExampleArtifactDefinition[];
  isAuthenticated: boolean;
  origin: string;
}) {
  const router = useRouter();
  const [managedArtifact, setManagedArtifact] = useState<ArtifactSummary>();
  const isEmpty = artifacts.length === 0;

  const installCommand = `curl ${origin}/install -fsS | bash`;
  const templateCommand =
    'docscn template get html-effectiveness-code-approaches --output artifact.html';
  const publishCommand = `docscn publish artifact.html --host ${origin}`;

  const steps = [
    { label: 'Install the CLI', command: installCommand },
    { label: 'Grab a starter template', command: templateCommand },
    { label: 'Publish to a review URL', command: publishCommand },
  ];

  const featuredExamples = examples.filter((e) =>
    FEATURED_STARTER_IDS.includes(e.id),
  );

  const commentedCount = artifacts.filter(
    (artifact) => artifact.openThreadCount > 0,
  ).length;

  return (
    <Shell className="space-y-8 py-10">
      <AnonymousClaimSync isAuthenticated={isAuthenticated} />
      {managedArtifact ? (
        <ArtifactSettingsDialog
          artifactId={managedArtifact.id}
          artifactTitle={managedArtifact.metadata.title}
          onClose={() => setManagedArtifact(undefined)}
          onDeleted={() => {
            setManagedArtifact(undefined);
            router.refresh();
          }}
          onRenamed={() => router.refresh()}
        />
      ) : null}
      <AppPageHeader
        actions={
          <Button asChild>
            <Link href="/publish">Publish a page</Link>
          </Button>
        }
        description={
          isEmpty
            ? 'Three commands take you from an empty terminal to a page you can share.'
            : undefined
        }
        title={
          isEmpty ? (
            'Publish your first page'
          ) : commentedCount ? (
            <>
              <span className="marked -ml-[0.12em] px-[0.12em]">
                {commentedCount} {commentedCount === 1 ? 'page' : 'pages'}
              </span>{' '}
              {commentedCount === 1 ? 'needs' : 'need'} another look
            </>
          ) : (
            'Your pages'
          )
        }
      />

      {isEmpty ? (
        <>
          <CommandSteps steps={steps} />
          {isAuthenticated ? null : (
            <Button asChild variant="outline">
              <Link href="/sign-in">Sign in to claim pages</Link>
            </Button>
          )}
          <div className="space-y-8 pt-8">
            <ExampleGallery
              description="Open one to see what your agent can make, then publish your own version."
              examples={featuredExamples}
              heading="Start from a page that works"
            />
            <Button asChild variant="outline">
              <Link href="/templates">All {examples.length} templates</Link>
            </Button>
          </div>
        </>
      ) : (
        <table className="w-full table-fixed text-left text-[0.9375rem]">
          <thead className="border-b-2 border-foreground text-sm text-muted-foreground">
            <tr>
              <th className="py-2 pr-4 font-semibold" scope="col">
                Page
              </th>
              <th
                className="hidden w-48 py-2 pr-4 font-semibold lg:table-cell"
                scope="col"
              >
                Kind
              </th>
              <th className="w-24 py-2 pr-4 font-semibold sm:w-28" scope="col">
                Comments
              </th>
              <th
                className="hidden w-36 py-2 pr-4 font-semibold md:table-cell"
                scope="col"
              >
                Who can see it
              </th>
              <th
                className="hidden w-20 py-2 pr-4 font-semibold md:table-cell"
                scope="col"
              >
                Version
              </th>
              <th
                className="hidden w-28 py-2 pr-4 font-semibold sm:table-cell"
                scope="col"
              >
                Published
              </th>
              <th className="w-10 py-2" scope="col">
                <span className="sr-only">Settings</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {artifacts.map((artifact) => (
              <tr
                className="border-b border-border hover:bg-secondary"
                key={artifact.id}
              >
                <td className="py-4 pr-4">
                  <h2 className="font-bold leading-6">
                    <Link
                      className="break-words underline-offset-4 hover:underline"
                      href={getArtifactPath(artifact)}
                      prefetch={false}
                    >
                      {artifact.metadata.title}
                    </Link>
                  </h2>
                  {artifact.metadata.description ? (
                    <p className="truncate text-sm text-muted-foreground">
                      {artifact.metadata.description}
                    </p>
                  ) : null}
                </td>
                <td className="hidden py-4 pr-4 lg:table-cell">
                  {formatKind(artifact.metadata.kind)}
                </td>
                <td className="py-4 pr-4">
                  {artifact.openThreadCount ? (
                    <Badge className="text-sm" tone="mark">
                      {artifact.openThreadCount} open
                    </Badge>
                  ) : (
                    <span className="text-muted-foreground">None</span>
                  )}
                </td>
                <td className="hidden py-4 pr-4 md:table-cell">
                  {artifact.isOwner
                    ? visibilityLabels[artifact.metadata.visibility]
                    : 'Shared with you'}
                </td>
                <td className="hidden py-4 pr-4 md:table-cell">
                  v{artifact.revisionCount}
                </td>
                <td className="hidden py-4 pr-4 sm:table-cell">
                  <time
                    dateTime={artifact.metadata.createdAt}
                    suppressHydrationWarning
                  >
                    {new Date(artifact.metadata.createdAt).toLocaleDateString(
                      undefined,
                      { month: 'short', day: 'numeric' },
                    )}
                  </time>
                </td>
                <td className="py-2 text-right">
                  {artifact.isOwner ? (
                    <Button
                      aria-label={`Rename or delete ${artifact.metadata.title}`}
                      className="h-10 w-10 px-0"
                      size="sm"
                      type="button"
                      variant="ghost"
                      onClick={() => setManagedArtifact(artifact)}
                    >
                      <Settings2 className="h-4 w-4" />
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Shell>
  );
}

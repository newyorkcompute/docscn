import { redirect } from 'next/navigation';
import {
  canMutateArtifact,
  findArtifactOutline,
  getArtifactAccessRole,
  listArtifactHandoffs,
  getArtifactRevision,
  listArtifactShares,
  listReviewThreads,
  RevisionHtmlUnavailableError,
} from '@docscn/db';
import { getArtifactPath, toArtifactOutline } from '@docscn/sdk';
import { findGalleryArtifact } from '../../../lib/gallery-artifacts.server';
import { getVerifiedEmail } from '../../../lib/email-verification';
import { listMentionNames } from '../../../lib/notify';
import { getServerSession } from '../../../lib/session';
import { EmailVerificationNotice } from '../../../components/email-verification-notice';
import { ArtifactWorkspace } from '../../../components/artifact-workspace';

export const dynamic = 'force-dynamic';

export default async function ArtifactPage({
  params,
}: {
  params: Promise<{ artifactId: string }>;
}) {
  const { artifactId } = await params;
  const session = await getServerSession();
  const accessOptions = {
    includeUnlisted: true,
    viewerUserId: session?.user.id,
    viewerEmail: getVerifiedEmail(session?.user),
  };
  const publishedArtifact = await findArtifactOutline(
    artifactId,
    accessOptions,
  );
  const galleryArtifact = publishedArtifact
    ? undefined
    : await findGalleryArtifact(artifactId);
  const artifact =
    publishedArtifact ??
    (galleryArtifact && toArtifactOutline(galleryArtifact));

  if (artifact?.metadata.kind === 'docs-site') {
    redirect(getArtifactPath(artifact));
  }

  const isGalleryArtifact = Boolean(galleryArtifact);
  const canRevise = Boolean(
    artifact && canMutateArtifact(artifact, session?.user.id),
  );
  // Only the current revision is sent. The browser loads others when selected.
  const [currentRevision, threads, accessRole, shares, handoffs] =
    await Promise.all([
      publishedArtifact
        ? getArtifactRevision(
            publishedArtifact.id,
            publishedArtifact.currentRevisionId,
          ).catch((error) => {
            if (error instanceof RevisionHtmlUnavailableError) {
              return undefined;
            }

            throw error;
          })
        : galleryArtifact?.revisions[0],
      artifact ? listReviewThreads(artifact.id) : [],
      publishedArtifact
        ? getArtifactAccessRole(publishedArtifact, accessOptions)
        : undefined,
      publishedArtifact && canRevise
        ? listArtifactShares(publishedArtifact.id)
        : [],
      publishedArtifact ? listArtifactHandoffs(publishedArtifact.id) : [],
    ]);
  const isAuthenticated = Boolean(session);
  const canComment =
    isAuthenticated &&
    Boolean(artifact) &&
    !isGalleryArtifact &&
    Boolean(
      accessRole === 'owner' ||
      accessRole === 'commenter' ||
      (accessRole === 'viewer' && artifact?.metadata.visibility !== 'private'),
    );

  const mentionNames =
    publishedArtifact && canComment && session
      ? await listMentionNames(publishedArtifact, session.user.id)
      : [];

  return (
    <main className="app-page">
      {artifact ? null : <EmailVerificationNotice user={session?.user} />}
      <ArtifactWorkspace
        artifact={artifact}
        artifactId={artifactId}
        currentHtml={currentRevision?.html}
        canComment={canComment}
        canRevise={canRevise}
        accessRole={accessRole}
        handoffs={handoffs}
        mentionNames={mentionNames}
        shares={shares}
        isAuthenticated={isAuthenticated}
        threads={threads}
      />
    </main>
  );
}

import { redirect } from 'next/navigation';
import {
  canMutateArtifact,
  findArtifactOutline,
  getArtifactAccessRole,
  listArtifactHandoffs,
  getArtifactRevision,
  listArtifactShares,
  listReviewThreads,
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
  const publishedArtifact = await findArtifactOutline(artifactId, {
    includeUnlisted: true,
    viewerUserId: session?.user.id,
    viewerEmail: getVerifiedEmail(session?.user),
  });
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
  // Only the current revision is sent. The browser loads others when selected.
  const [currentRevision, threads] = await Promise.all([
    publishedArtifact
      ? getArtifactRevision(
          publishedArtifact.id,
          publishedArtifact.currentRevisionId,
        )
      : galleryArtifact?.revisions[0],
    artifact ? listReviewThreads(artifact.id) : [],
  ]);
  const isAuthenticated = Boolean(session);
  const accessOptions = {
    includeUnlisted: true,
    viewerUserId: session?.user.id,
    viewerEmail: getVerifiedEmail(session?.user),
  };
  const [accessRole, shares] =
    artifact && !isGalleryArtifact
      ? await Promise.all([
          getArtifactAccessRole(artifact, accessOptions),
          canMutateArtifact(artifact, session?.user.id)
            ? listArtifactShares(artifact.id)
            : Promise.resolve([]),
        ])
      : [undefined, []];
  const canComment =
    isAuthenticated &&
    Boolean(artifact) &&
    !isGalleryArtifact &&
    Boolean(
      accessRole === 'owner' ||
      accessRole === 'commenter' ||
      (accessRole === 'viewer' && artifact?.metadata.visibility !== 'private'),
    );
  const canRevise = Boolean(
    artifact && canMutateArtifact(artifact, session?.user.id),
  );

  const [handoffs, mentionNames] =
    artifact && !isGalleryArtifact
      ? await Promise.all([
          listArtifactHandoffs(artifact.id),
          canComment && session
            ? listMentionNames(artifact, session.user.id)
            : Promise.resolve([]),
        ])
      : [[], []];

  return (
    <main className="app-page">
      {artifact ? null : <EmailVerificationNotice user={session?.user} />}
      <ArtifactWorkspace
        artifact={artifact}
        artifactId={artifactId}
        currentHtml={currentRevision?.html ?? ''}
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

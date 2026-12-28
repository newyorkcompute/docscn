import { after } from 'next/server';
import {
  createNotifications,
  listArtifactPeople,
  listThreadCommenterIds,
  type ArtifactPerson,
} from '@docscn/db';
import {
  agentMentionName,
  findMentions,
  type Actor,
  type AgentHandoff,
  type ArtifactOutline,
  type NotificationType,
} from '@docscn/sdk';
import {
  getVerifiedEmail,
  isEmailVerificationRequired,
} from './email-verification';
import { sendNotificationEmail } from './mailer';
import {
  describeNotification,
  getNotificationPath,
} from './notification-content';
import type { RequestPrincipal } from './publisher';
import { hitRateLimit } from './rate-limit';

const emailsPerArtifactPerHour = 20;
/** Across artifacts, so publishing many of them does not send more email. */
const emailsPerSenderPerHour = 100;

type Recipient = { person: ArtifactPerson; type: NotificationType };

function listPeople(artifact: ArtifactOutline) {
  return listArtifactPeople(artifact, {
    trustUnverifiedEmails: !isEmailVerificationRequired(),
  });
}

/**
 * People the viewer may mention. Only the owner can see who was invited, so
 * others get the people whose names already appear on the page.
 */
function filterMentionable(
  people: ArtifactPerson[],
  artifact: ArtifactOutline,
  viewerUserId: string,
) {
  const viewerIsOwner = artifact.ownerUserId === viewerUserId;

  return people.filter(
    (person) =>
      viewerIsOwner ||
      person.hasCommented ||
      (person.isOwner && artifact.metadata.visibility === 'private'),
  );
}

export async function listMentionNames(
  artifact: ArtifactOutline,
  viewerUserId: string,
) {
  const people = filterMentionable(
    await listPeople(artifact),
    artifact,
    viewerUserId,
  );

  return [
    ...new Set(
      people
        .filter((person) => person.id !== viewerUserId)
        .map((person) => person.name),
    ),
  ].sort((a, b) => a.localeCompare(b));
}

async function deliver(input: {
  artifact: ArtifactOutline;
  threadId?: string;
  actor: Actor;
  senderUserId: string;
  excerpt: string;
  recipients: Recipient[];
}) {
  const emails = await createNotifications({
    artifactId: input.artifact.id,
    threadId: input.threadId,
    actor: input.actor,
    excerpt: input.excerpt,
    recipients: input.recipients,
  });

  after(async () => {
    for (const { person, type, excerpt } of emails) {
      const to = getVerifiedEmail(person);

      if (
        !to ||
        (await hitRateLimit(
          `notification-email:${person.id}:${input.artifact.id}`,
          emailsPerArtifactPerHour,
          60 * 60 * 1000,
        )) ||
        (await hitRateLimit(
          `notification-email-sender:${input.senderUserId}`,
          emailsPerSenderPerHour,
          60 * 60 * 1000,
        ))
      ) {
        continue;
      }

      try {
        await sendNotificationEmail({
          to,
          subject: describeNotification({
            type,
            actorName: input.actor.name,
            artifactTitle: input.artifact.metadata.title,
          }),
          excerpt,
          path: getNotificationPath(input.artifact.slug, input.threadId),
        });
      } catch (error) {
        console.error('Notification email failed.', error);
      }
    }
  });
}

/** The change is already saved, so a failed notification must not undo it. */
async function notifySafely(notify: () => Promise<void>) {
  try {
    await notify();
  } catch (error) {
    console.error('Notifications failed.', error);
  }
}

/** Notifies mentioned people, everyone in the thread, and the owner. */
export function notifyAboutComment(input: {
  artifact: ArtifactOutline;
  threadId: string;
  isNewThread: boolean;
  body: string;
  actor: Actor;
  principal: RequestPrincipal;
}) {
  return notifySafely(async () => {
    const { artifact, principal } = input;
    const [people, commenterIds] = await Promise.all([
      listPeople(artifact),
      listThreadCommenterIds(artifact.id, [input.threadId]),
    ]);
    const mentionable = filterMentionable(people, artifact, principal.userId);
    const mentions = findMentions(input.body, [
      agentMentionName,
      ...mentionable.flatMap((person) => [person.name, person.email]),
    ]);
    const mentionedIds = new Set(
      mentionable
        .filter(
          (person) => mentions.has(person.name) || mentions.has(person.email),
        )
        .map((person) => person.id),
    );

    const recipients = people.flatMap<Recipient>((person) => {
      const isSender = person.id === principal.userId;

      // People hear from their own agent, but not from themselves.
      if (isSender && principal.kind === 'session') {
        return [];
      }

      if (mentionedIds.has(person.id)) {
        return [{ person, type: 'mention' }];
      }

      if (input.isNewThread) {
        return person.isOwner && !isSender ? [{ person, type: 'comment' }] : [];
      }

      return person.isOwner || commenterIds.has(person.id)
        ? [{ person, type: 'reply' }]
        : [];
    });

    await deliver({
      artifact,
      threadId: input.threadId,
      actor: input.actor,
      senderUserId: principal.userId,
      excerpt: input.body,
      recipients,
    });
  });
}

/** Tells reviewers that a revision resolved the threads they commented on. */
export function notifyAboutRevision(input: {
  artifact: ArtifactOutline;
  resolvedThreadIds: string[];
  isHandoff: boolean;
  summary: string;
  actor: Actor;
  principal: RequestPrincipal;
}) {
  return notifySafely(async () => {
    const { artifact, principal } = input;
    const [people, commenterIds] = await Promise.all([
      listPeople(artifact),
      listThreadCommenterIds(artifact.id, input.resolvedThreadIds),
    ]);

    await deliver({
      artifact,
      actor: input.actor,
      senderUserId: principal.userId,
      excerpt: input.summary,
      recipients: people.flatMap<Recipient>((person) => {
        if (person.id === principal.userId && principal.kind === 'session') {
          return [];
        }

        if (person.isOwner && input.isHandoff) {
          return [{ person, type: 'handoff-done' }];
        }

        return commenterIds.has(person.id)
          ? [{ person, type: 'revision' }]
          : [];
      }),
    });
  });
}

/** Tells the owner that their agent stopped without a revision. */
export function notifyAboutHandoff(input: {
  artifact: ArtifactOutline;
  handoff: AgentHandoff;
  type: 'handoff-done' | 'handoff-failed';
  actor: Actor;
}) {
  return notifySafely(async () => {
    const owner = (await listPeople(input.artifact)).find(
      (person) => person.isOwner,
    );

    if (owner) {
      await deliver({
        artifact: input.artifact,
        threadId:
          input.handoff.threadIds.length === 1
            ? input.handoff.threadIds[0]
            : undefined,
        actor: input.actor,
        senderUserId: owner.id,
        excerpt: input.handoff.message ?? '',
        recipients: [{ person: owner, type: input.type }],
      });
    }
  });
}

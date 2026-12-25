import { randomUUID } from 'node:crypto';
import {
  and,
  count,
  desc,
  eq,
  exists,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
} from 'drizzle-orm';
import type {
  Actor,
  ArtifactOutline,
  Notification,
  NotificationPreferences,
  NotificationType,
} from '@docscn/sdk';
import { getDb, isDatabaseConfigured } from './client';
import { listArtifactShares, normalizeShareEmail } from './repository';
import {
  artifacts,
  artifactShares,
  notificationPreferences,
  notifications,
  reviewComments,
  reviewThreads,
  user,
} from './schema';

const excerptMaxLength = 280;

export interface ArtifactPerson {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  isOwner: boolean;
  /** Wrote a comment on the artifact, so other reviewers know their name. */
  hasCommented: boolean;
}

/** User ids of the people who commented, without comments by their agents. */
async function listCommenterIds(filter: {
  artifactId: string;
  threadIds?: string[];
}) {
  const rows = await getDb()
    .selectDistinct({ userId: reviewComments.authorUserId })
    .from(reviewComments)
    .innerJoin(reviewThreads, eq(reviewThreads.id, reviewComments.threadId))
    .where(
      and(
        eq(reviewThreads.artifactId, filter.artifactId),
        eq(reviewComments.role, 'human'),
        isNotNull(reviewComments.authorUserId),
        filter.threadIds
          ? inArray(reviewThreads.id, filter.threadIds)
          : undefined,
      ),
    );

  return new Set(rows.flatMap((row) => row.userId ?? []));
}

export async function listThreadCommenterIds(
  artifactId: string,
  threadIds: string[],
): Promise<Set<string>> {
  return isDatabaseConfigured() && threadIds.length
    ? listCommenterIds({ artifactId, threadIds })
    : new Set();
}

/**
 * Accounts involved with an artifact that can open it now: its owner, invited
 * people, and commenters.
 */
export async function listArtifactPeople(
  artifact: ArtifactOutline,
  options: { trustUnverifiedEmails: boolean },
): Promise<ArtifactPerson[]> {
  if (!isDatabaseConfigured() || !artifact.ownerUserId) {
    return [];
  }

  const [shares, commenterIds] = await Promise.all([
    listArtifactShares(artifact.id),
    listCommenterIds({ artifactId: artifact.id }),
  ]);
  const shareEmails = new Set(shares.map((share) => share.email));
  const rows = await getDb()
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
    })
    .from(user)
    .where(
      or(
        inArray(user.id, [artifact.ownerUserId, ...commenterIds]),
        shareEmails.size ? inArray(user.email, [...shareEmails]) : undefined,
      ),
    );

  return rows.flatMap<ArtifactPerson>((row) => {
    const isOwner = row.id === artifact.ownerUserId;
    const hasCommented = commenterIds.has(row.id);
    const isInvited =
      shareEmails.has(normalizeShareEmail(row.email) ?? '') &&
      (row.emailVerified || options.trustUnverifiedEmails);

    return isOwner ||
      isInvited ||
      (hasCommented && artifact.metadata.visibility !== 'private')
      ? [{ ...row, isOwner, hasCommented }]
      : [];
  });
}

/**
 * Adds one inbox entry per recipient. Returns the recipients who also want an
 * email.
 */
export async function createNotifications(input: {
  artifactId: string;
  threadId?: string;
  actor: Actor;
  excerpt: string;
  recipients: Array<{ person: ArtifactPerson; type: NotificationType }>;
}) {
  if (!isDatabaseConfigured() || !input.recipients.length) {
    return [];
  }

  const text = input.excerpt.replace(/\s+/g, ' ').trim();
  const excerpt =
    text.length > excerptMaxLength
      ? `${text.slice(0, excerptMaxLength - 1).trimEnd()}…`
      : text;
  const createdAt = new Date().toISOString();

  await getDb()
    .insert(notifications)
    .values(
      input.recipients.map(({ person, type }) => ({
        id: `notification-${randomUUID()}`,
        userId: person.id,
        type,
        artifactId: input.artifactId,
        threadId: input.threadId,
        actor: input.actor,
        excerpt,
        createdAt,
      })),
    );

  const optedOut = await getDb()
    .select({ userId: notificationPreferences.userId })
    .from(notificationPreferences)
    .where(
      and(
        inArray(
          notificationPreferences.userId,
          input.recipients.map(({ person }) => person.id),
        ),
        eq(notificationPreferences.emailEnabled, false),
      ),
    );
  const optedOutIds = new Set(optedOut.map((row) => row.userId));

  return input.recipients
    .filter(({ person }) => !optedOutIds.has(person.id))
    .map((recipient) => ({ ...recipient, excerpt }));
}

interface NotificationViewer {
  userId: string;
  /** Set only when the email may be used to match artifact shares. */
  verifiedEmail?: string;
}

/** Hides notifications about artifacts the user can no longer open. */
function visibleTo(viewer: NotificationViewer) {
  const email = normalizeShareEmail(viewer.verifiedEmail);

  return and(
    eq(notifications.userId, viewer.userId),
    or(
      ne(artifacts.visibility, 'private'),
      eq(artifacts.ownerUserId, viewer.userId),
      email
        ? exists(
            getDb()
              .select({ id: artifactShares.id })
              .from(artifactShares)
              .where(
                and(
                  eq(artifactShares.artifactId, artifacts.id),
                  eq(artifactShares.email, email),
                ),
              ),
          )
        : undefined,
    ),
  );
}

export async function listNotifications(
  viewer: NotificationViewer,
  options: { unreadOnly?: boolean; limit?: number } = {},
): Promise<Notification[]> {
  if (!isDatabaseConfigured()) {
    return [];
  }

  const rows = await getDb()
    .select({
      notification: notifications,
      artifact: {
        id: artifacts.id,
        slug: artifacts.slug,
        title: artifacts.title,
      },
    })
    .from(notifications)
    .innerJoin(artifacts, eq(artifacts.id, notifications.artifactId))
    .where(
      and(
        visibleTo(viewer),
        options.unreadOnly ? isNull(notifications.readAt) : undefined,
      ),
    )
    .orderBy(desc(notifications.createdAt))
    .limit(options.limit ?? 50);

  return rows.map(({ notification, artifact }) => ({
    id: notification.id,
    type: notification.type,
    artifact,
    threadId: notification.threadId ?? undefined,
    actor: notification.actor,
    excerpt: notification.excerpt,
    createdAt: notification.createdAt,
    readAt: notification.readAt ?? undefined,
  }));
}

export async function countUnreadNotifications(
  viewer: NotificationViewer,
): Promise<number> {
  if (!isDatabaseConfigured()) {
    return 0;
  }

  const [row] = await getDb()
    .select({ unread: count() })
    .from(notifications)
    .innerJoin(artifacts, eq(artifacts.id, notifications.artifactId))
    .where(and(visibleTo(viewer), isNull(notifications.readAt)));

  return row?.unread ?? 0;
}

/** Marks everything read unless ids or a thread narrow it down. */
export async function markNotificationsRead(input: {
  userId: string;
  ids?: string[];
  threadId?: string;
}): Promise<void> {
  if (!isDatabaseConfigured()) {
    return;
  }

  await getDb()
    .update(notifications)
    .set({ readAt: new Date().toISOString() })
    .where(
      and(
        eq(notifications.userId, input.userId),
        isNull(notifications.readAt),
        input.ids ? inArray(notifications.id, input.ids) : undefined,
        input.threadId ? eq(notifications.threadId, input.threadId) : undefined,
      ),
    );
}

export async function getNotificationPreferences(
  userId: string,
): Promise<NotificationPreferences> {
  if (!isDatabaseConfigured()) {
    return { emailEnabled: true };
  }

  const [row] = await getDb()
    .select({ emailEnabled: notificationPreferences.emailEnabled })
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userId, userId))
    .limit(1);

  return row ?? { emailEnabled: true };
}

export async function updateNotificationPreferences(
  userId: string,
  preferences: NotificationPreferences,
): Promise<NotificationPreferences> {
  await getDb()
    .insert(notificationPreferences)
    .values({ userId, ...preferences })
    .onConflictDoUpdate({
      target: notificationPreferences.userId,
      set: preferences,
    });

  return preferences;
}

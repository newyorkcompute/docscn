import type { NotificationType } from '@docscn/sdk';

export function describeNotification(input: {
  type: NotificationType;
  actorName: string;
  artifactTitle: string;
}) {
  const { actorName, artifactTitle } = input;

  switch (input.type) {
    case 'mention':
      return `${actorName} mentioned you on "${artifactTitle}"`;
    case 'comment':
      return `${actorName} commented on "${artifactTitle}"`;
    case 'reply':
      return `${actorName} replied on "${artifactTitle}"`;
    case 'revision':
      return `${actorName} addressed your comments on "${artifactTitle}"`;
    case 'handoff-done':
      return `${actorName} finished the comments you sent on "${artifactTitle}"`;
    case 'handoff-failed':
      return `${actorName} could not finish the comments you sent on "${artifactTitle}"`;
  }
}

export function getNotificationPath(artifactSlug: string, threadId?: string) {
  return `/artifacts/${artifactSlug}${threadId ? `#thread-${threadId}` : ''}`;
}

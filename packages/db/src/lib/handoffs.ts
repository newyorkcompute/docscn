import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, inArray, ne } from 'drizzle-orm';
import type {
  AgentHandoff,
  AgentHandoffStatus,
  AgentHandoffSummary,
} from '@docscn/sdk';
import { getDb, isDatabaseConfigured } from './client';
import { agentHandoffs, artifacts, reviewThreads } from './schema';

type Transaction = Parameters<
  Parameters<ReturnType<typeof getDb>['transaction']>[0]
>[0];

export const activeHandoffStatuses: AgentHandoffStatus[] = [
  'queued',
  'working',
];

/** The handoff was finished or canceled before the agent submitted its work. */
export class HandoffClosedError extends Error {
  constructor() {
    super('This handoff is already finished or was canceled.');
  }
}

function mapHandoffRow(row: typeof agentHandoffs.$inferSelect): AgentHandoff {
  return {
    id: row.id,
    artifactId: row.artifactId,
    threadIds: row.threadIds,
    status: row.status,
    agentName: row.agentName ?? undefined,
    message: row.message ?? undefined,
    resultRevisionId: row.resultRevisionId ?? undefined,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Serializes handoff changes on one artifact. */
async function lockArtifact(tx: Transaction, artifactId: string) {
  await tx
    .select({ id: artifacts.id })
    .from(artifacts)
    .where(eq(artifacts.id, artifactId))
    .for('update');
}

/**
 * Queues unresolved threads for the owner's agent. Threads that an agent
 * already has are skipped; returns undefined when none are left to send.
 */
export async function createAgentHandoff(input: {
  artifactId: string;
  requestedByUserId: string;
  threadIds?: string[];
}): Promise<AgentHandoff | undefined> {
  if (!isDatabaseConfigured()) {
    return undefined;
  }

  return getDb().transaction(async (tx) => {
    await lockArtifact(tx, input.artifactId);

    const openThreads = await tx
      .select({ id: reviewThreads.id })
      .from(reviewThreads)
      .where(
        and(
          eq(reviewThreads.artifactId, input.artifactId),
          ne(reviewThreads.status, 'resolved'),
        ),
      );
    const activeHandoffs = await tx
      .select({ threadIds: agentHandoffs.threadIds })
      .from(agentHandoffs)
      .where(
        and(
          eq(agentHandoffs.artifactId, input.artifactId),
          inArray(agentHandoffs.status, activeHandoffStatuses),
        ),
      );
    const busyThreadIds = new Set(
      activeHandoffs.flatMap((handoff) => handoff.threadIds),
    );
    const threadIds = openThreads
      .map((thread) => thread.id)
      .filter(
        (id) =>
          !busyThreadIds.has(id) &&
          (!input.threadIds || input.threadIds.includes(id)),
      );

    if (!threadIds.length) {
      return undefined;
    }

    const now = new Date().toISOString();
    const [row] = await tx
      .insert(agentHandoffs)
      .values({
        id: `handoff-${randomUUID()}`,
        artifactId: input.artifactId,
        threadIds,
        status: 'queued',
        requestedByUserId: input.requestedByUserId,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return row && mapHandoffRow(row);
  });
}

/** The latest handoffs of an artifact, newest first. */
export async function listArtifactHandoffs(
  artifactId: string,
): Promise<AgentHandoff[]> {
  if (!isDatabaseConfigured()) {
    return [];
  }

  const rows = await getDb()
    .select()
    .from(agentHandoffs)
    .where(eq(agentHandoffs.artifactId, artifactId))
    .orderBy(desc(agentHandoffs.createdAt))
    .limit(50);

  return rows.map(mapHandoffRow);
}

/** Unfinished handoffs on all artifacts of an owner, oldest first. */
export async function listActiveHandoffs(
  ownerUserId: string,
): Promise<AgentHandoffSummary[]> {
  if (!isDatabaseConfigured()) {
    return [];
  }

  const rows = await getDb()
    .select({
      handoff: agentHandoffs,
      artifact: {
        id: artifacts.id,
        slug: artifacts.slug,
        title: artifacts.title,
      },
    })
    .from(agentHandoffs)
    .innerJoin(artifacts, eq(artifacts.id, agentHandoffs.artifactId))
    .where(
      and(
        eq(artifacts.ownerUserId, ownerUserId),
        inArray(agentHandoffs.status, activeHandoffStatuses),
      ),
    )
    .orderBy(asc(agentHandoffs.createdAt));

  return rows.map(({ handoff, artifact }) => ({
    ...mapHandoffRow(handoff),
    artifact,
  }));
}

export async function findAgentHandoff(
  handoffId: string,
): Promise<AgentHandoff | undefined> {
  if (!isDatabaseConfigured()) {
    return undefined;
  }

  const [row] = await getDb()
    .select()
    .from(agentHandoffs)
    .where(eq(agentHandoffs.id, handoffId))
    .limit(1);

  return row && mapHandoffRow(row);
}

/**
 * Gives a queued handoff to one agent. Revisions replace the whole page, so
 * only one handoff per artifact may be in progress.
 */
export async function claimAgentHandoff(input: {
  handoff: AgentHandoff;
  agentName: string;
}): Promise<AgentHandoff | 'not-queued' | 'artifact-busy'> {
  return getDb().transaction(async (tx) => {
    await lockArtifact(tx, input.handoff.artifactId);

    const [working] = await tx
      .select({ id: agentHandoffs.id })
      .from(agentHandoffs)
      .where(
        and(
          eq(agentHandoffs.artifactId, input.handoff.artifactId),
          eq(agentHandoffs.status, 'working'),
          ne(agentHandoffs.id, input.handoff.id),
        ),
      )
      .limit(1);

    if (working) {
      return 'artifact-busy';
    }

    const [row] = await tx
      .update(agentHandoffs)
      .set({
        status: 'working',
        agentName: input.agentName,
        updatedAt: new Date().toISOString(),
      })
      .where(
        and(
          eq(agentHandoffs.id, input.handoff.id),
          eq(agentHandoffs.status, 'queued'),
        ),
      )
      .returning();

    return row ? mapHandoffRow(row) : 'not-queued';
  });
}

/** Returns undefined when the handoff is no longer active. */
export async function updateAgentHandoff(input: {
  handoffId: string;
  /** Omit to report progress on a handoff that is being worked on. */
  status?: 'done' | 'failed' | 'canceled';
  message?: string;
}): Promise<AgentHandoff | undefined> {
  const [row] = await getDb()
    .update(agentHandoffs)
    .set({
      status: input.status,
      message: input.message,
      updatedAt: new Date().toISOString(),
    })
    .where(
      and(
        eq(agentHandoffs.id, input.handoffId),
        inArray(
          agentHandoffs.status,
          input.status ? activeHandoffStatuses : ['working'],
        ),
      ),
    )
    .returning();

  return row && mapHandoffRow(row);
}

export async function completeHandoffWithRevision(
  tx: Transaction,
  input: {
    artifactId: string;
    handoffId: string;
    revisionId: string;
    message: string;
  },
) {
  const updated = await tx
    .update(agentHandoffs)
    .set({
      status: 'done',
      message: input.message,
      resultRevisionId: input.revisionId,
      updatedAt: new Date().toISOString(),
    })
    .where(
      and(
        eq(agentHandoffs.id, input.handoffId),
        eq(agentHandoffs.artifactId, input.artifactId),
        inArray(agentHandoffs.status, activeHandoffStatuses),
      ),
    )
    .returning({ id: agentHandoffs.id });

  if (!updated.length) {
    throw new HandoffClosedError();
  }
}

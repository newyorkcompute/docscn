import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  and,
  count,
  desc,
  eq,
  getTableColumns,
  inArray,
  isNull,
  max,
  ne,
  notExists,
  or,
  sql,
} from 'drizzle-orm';
import type {
  Actor,
  ApiKey,
  ApiKeyPrincipal,
  Artifact,
  ArtifactAccessRole,
  ArtifactOutline,
  ArtifactRevision,
  ArtifactRevisionOutline,
  ArtifactShare,
  ArtifactShareRole,
  ArtifactSummary,
  ArtifactVisibility,
  ClaimArtifactsInput,
  ClaimArtifactsResult,
  CliLoginApproval,
  CliLoginPollResult,
  CliLoginRequest,
  CreatedApiKey,
  CreateApiKeyInput,
  CreateArtifactInput,
  CreateReviewCommentInput,
  CreateReviewThreadInput,
  PublishResult,
  ReviewComment,
  ReviewThread,
  SubmitRevisionInput,
  UpdateReviewThreadStatusInput,
} from '@docscn/sdk';
import { slugifyArtifactTitle, toArtifactOutline } from '@docscn/sdk';
import { getArtifactStorage } from '@docscn/storage';
import { getDb, isDatabaseConfigured } from './client';
import { disconnectAllApps } from './connected-apps';
import { completeHandoffWithRevision } from './handoffs';
import {
  apiKeys,
  artifactClaims,
  artifactRevisions,
  artifactShares,
  artifacts,
  cliDeviceLogins,
  reviewComments,
  reviewThreads,
  siteBlobs,
  siteFiles,
  user,
} from './schema';
import {
  getArtifactById as getMockArtifactById,
  getArtifacts as getMockArtifacts,
  getReviewThreads as getMockReviewThreads,
} from './db';

const runtimeArtifacts: Artifact[] = [];
const runtimeThreads: ReviewThread[] = [];
const runtimeArtifactClaims: Array<typeof artifactClaims.$inferSelect> = [];
const runtimeArtifactShares: ArtifactShare[] = [];
const apiKeyTokenPrefix = 'docscn_sk_';
const lastUsedPrecisionMs = 60 * 1000;
const cliLoginTtlMs = 10 * 60 * 1000;
const cliLoginIntervalSeconds = 2;
const claimTokenPrefix = 'docscn_claim_';
const anonymousArtifactClaimTtlDays = 90;
const anonymousArtifactClaimTtlMs =
  anonymousArtifactClaimTtlDays * 24 * 60 * 60 * 1000;

interface ArtifactAccessOptions {
  includeUnlisted?: boolean;
  viewerUserId?: string | null;
  viewerEmail?: string | null;
}

/** An artifact without its revisions. */
export type ArtifactDetails = Omit<Artifact, 'revisions'>;

interface ArtifactAccessContext extends ArtifactAccessOptions {
  sharedArtifactIds?: Set<string>;
}

function canViewArtifactVisibility(
  artifact: {
    id: string;
    ownerUserId?: string | null;
    visibility: ArtifactVisibility;
  },
  options: ArtifactAccessContext = {},
) {
  if (artifact.ownerUserId && artifact.ownerUserId === options.viewerUserId) {
    return true;
  }

  if (artifact.visibility === 'public') {
    return true;
  }

  return (
    (artifact.visibility === 'unlisted' && options.includeUnlisted === true) ||
    (artifact.visibility === 'private' &&
      Boolean(options.sharedArtifactIds?.has(artifact.id)))
  );
}

function canViewArtifact(
  artifact: ArtifactOutline,
  options: ArtifactAccessContext = {},
) {
  return canViewArtifactVisibility(
    {
      id: artifact.id,
      ownerUserId: artifact.ownerUserId,
      visibility: artifact.metadata.visibility,
    },
    options,
  );
}

function canViewArtifactRow(
  artifact: typeof artifacts.$inferSelect,
  options: ArtifactAccessContext = {},
) {
  return canViewArtifactVisibility(artifact, options);
}

export function canMutateArtifact(
  artifact: ArtifactDetails,
  viewerUserId?: string | null,
) {
  return Boolean(artifact.ownerUserId && artifact.ownerUserId === viewerUserId);
}

export function normalizeShareEmail(email?: string | null) {
  return email?.trim().toLowerCase() || undefined;
}

function isArtifactShareRole(value: unknown): value is ArtifactShareRole {
  return value === 'viewer' || value === 'commenter';
}

function mapArtifactShareRow(
  row: typeof artifactShares.$inferSelect,
): ArtifactShare {
  return {
    id: row.id,
    artifactId: row.artifactId,
    email: row.email,
    role: row.role,
    createdAt: row.createdAt,
    invitedByUserId: row.invitedByUserId ?? undefined,
  };
}

function findRuntimeShare(artifactId: string, email?: string | null) {
  const normalizedEmail = normalizeShareEmail(email);

  if (!normalizedEmail) {
    return undefined;
  }

  return runtimeArtifactShares.find(
    (share) =>
      share.artifactId === artifactId && share.email === normalizedEmail,
  );
}

async function findArtifactShare(
  artifactId: string,
  email?: string | null,
): Promise<ArtifactShare | undefined> {
  const normalizedEmail = normalizeShareEmail(email);

  if (!normalizedEmail) {
    return undefined;
  }

  if (!isDatabaseConfigured()) {
    return findRuntimeShare(artifactId, normalizedEmail);
  }

  const rows = await getDb()
    .select()
    .from(artifactShares)
    .where(
      and(
        eq(artifactShares.artifactId, artifactId),
        eq(artifactShares.email, normalizedEmail),
      ),
    )
    .limit(1);

  return rows[0] ? mapArtifactShareRow(rows[0]) : undefined;
}

async function getSharedArtifactIds(email?: string | null) {
  const normalizedEmail = normalizeShareEmail(email);

  if (!normalizedEmail) {
    return new Set<string>();
  }

  if (!isDatabaseConfigured()) {
    return new Set(
      runtimeArtifactShares
        .filter((share) => share.email === normalizedEmail)
        .map((share) => share.artifactId),
    );
  }

  const rows = await getDb()
    .select({ artifactId: artifactShares.artifactId })
    .from(artifactShares)
    .where(eq(artifactShares.email, normalizedEmail));

  return new Set(rows.map((row) => row.artifactId));
}

async function storeRevisionHtml(input: {
  artifactId: string;
  revisionId: string;
  html: string;
}): Promise<{ html: string; htmlObjectKey?: string }> {
  const storage = getArtifactStorage();

  if (!storage) {
    return { html: input.html };
  }

  const objectRef = await storage.putHtml(input);

  return {
    html: '',
    htmlObjectKey: objectRef.key,
  };
}

/** The owner's HTML pages use all the storage they may have. */
export class HtmlStorageFullError extends Error {
  constructor(limitBytes: number) {
    super(
      `Your HTML pages use all ${limitBytes / 1024 / 1024} MB of your storage. Delete a page you no longer need, then try again.`,
    );
  }
}

/** The least a revision counts for, because its row takes up space as well. */
const minRevisionBytes = 4 * 1024;

/** Throws when another revision would put the owner over their storage limit. */
async function checkHtmlStorage(
  tx: DbTransaction,
  input: { ownerUserId: string; htmlBytes: number; limitBytes: number },
) {
  // Lock the owner so simultaneous publishes cannot pass the limit together.
  await tx
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, input.ownerUserId))
    .for('no key update');
  const [row] = await tx
    .select({
      used: sql`sum(greatest(${artifactRevisions.htmlBytes}, ${minRevisionBytes}::int))`.mapWith(
        Number,
      ),
    })
    .from(artifactRevisions)
    .innerJoin(artifacts, eq(artifacts.id, artifactRevisions.artifactId))
    .where(
      and(
        eq(artifacts.ownerUserId, input.ownerUserId),
        ne(artifacts.kind, 'docs-site'),
      ),
    );
  const newBytes = Math.max(input.htmlBytes, minRevisionBytes);

  if ((row?.used ?? 0) + newBytes > input.limitBytes) {
    throw new HtmlStorageFullError(input.limitBytes);
  }
}

/** Runs a transaction, and deletes the stored HTML again if it fails. */
async function saveStoredHtml(
  htmlObjectKey: string | undefined,
  save: (tx: DbTransaction) => Promise<void>,
) {
  try {
    await getDb().transaction(save);
  } catch (error) {
    await deleteStoredObjects(htmlObjectKey ? [htmlObjectKey] : []);
    throw error;
  }
}

/** The HTML exists, but object storage did not return it. */
export class RevisionHtmlUnavailableError extends Error {
  constructor() {
    super('The artifact HTML could not be read from storage.');
  }
}

async function readRevisionHtml(input: {
  html: string;
  htmlObjectKey: string | null;
}) {
  if (!input.htmlObjectKey) {
    return input.html;
  }

  const storage = getArtifactStorage();

  try {
    if (!storage) {
      throw new Error('Object storage is not configured.');
    }

    return await storage.getHtml(input.htmlObjectKey);
  } catch (error) {
    if (input.html) {
      return input.html;
    }

    console.error(`Could not read ${input.htmlObjectKey}:`, error);
    throw new RevisionHtmlUnavailableError();
  }
}

/** The rows are already gone, so a storage failure is logged, not thrown. */
export async function deleteStoredObjects(keys: string[]) {
  const storage = getArtifactStorage();

  if (!keys.length) {
    return;
  }

  if (!storage) {
    console.error(
      'Object storage is not configured. Files were left at:',
      keys,
    );
    return;
  }

  const results = await Promise.allSettled(
    keys.map((key) => storage.deleteObject(key)),
  );

  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      console.error(
        `Could not delete the stored file at ${keys[index]}:`,
        result.reason,
      );
    }
  });
}

export function createActorFromName(
  name: string,
  role: Actor['role'] = 'human',
): Actor {
  const trimmedName = name.trim() || 'Agent';
  return {
    id: `actor-${slugifyArtifactTitle(trimmedName) || 'agent'}`,
    name: trimmedName,
    role,
    avatarFallback: trimmedName.slice(0, 2).toUpperCase() || 'AI',
  };
}

function hashApiKey(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function createApiKeyToken() {
  return `${apiKeyTokenPrefix}${randomBytes(32).toString('base64url')}`;
}

function createCliDeviceCode() {
  return `docscn_dc_${randomBytes(32).toString('base64url')}`;
}

function createCliUserCode() {
  return randomBytes(8).toString('hex').toUpperCase();
}

function hashCliDeviceCode(deviceCode: string) {
  return createHash('sha256').update(deviceCode).digest('hex');
}

function createClaimToken() {
  return `${claimTokenPrefix}${randomBytes(32).toString('base64url')}`;
}

function hashClaimToken(claimToken: string) {
  return createHash('sha256').update(claimToken).digest('hex');
}

function isExpired(expiresAt: string, nowMs = Date.now()) {
  return Date.parse(expiresAt) <= nowMs;
}

function getAnonymousClaimExpiresAt(createdAt: string) {
  return new Date(
    Date.parse(createdAt) + anonymousArtifactClaimTtlMs,
  ).toISOString();
}

function mapApiKeyRow(row: typeof apiKeys.$inferSelect): ApiKey {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    keyPrefix: row.keyPrefix,
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt ?? undefined,
    revokedAt: row.revokedAt ?? undefined,
  };
}

function createPublishActor(input: CreateArtifactInput): Actor {
  return createActorFromName(
    input.authorName,
    input.source === 'web' ? 'human' : 'agent',
  );
}

export function createPublishedArtifact(input: CreateArtifactInput): Artifact {
  const now = new Date().toISOString();
  const id = `artifact-${randomUUID()}`;
  const revisionId = `revision-${randomUUID()}`;
  const slugBase = slugifyArtifactTitle(input.title) || 'untitled-artifact';
  const author = createPublishActor(input);

  return {
    id,
    // Whoever knows the slug can open an unlisted artifact, so it must be too
    // long to guess.
    slug: `${slugBase}-${randomBytes(8).toString('hex')}`,
    ownerUserId: input.ownerUserId,
    currentRevisionId: revisionId,
    metadata: {
      title: input.title.trim(),
      description: input.description.trim(),
      author,
      createdAt: now,
      visibility: input.visibility,
      kind: input.kind,
      tags: ['published'],
      source: input.source,
    },
    revisions: [
      {
        id: revisionId,
        version: 1,
        summary: 'Published from docscn.',
        html: input.html,
        createdAt: now,
        author,
        changeRequestIds: [],
      },
    ],
  };
}

function mapArtifactMetadata(
  artifact: typeof artifacts.$inferSelect,
): Artifact['metadata'] {
  return {
    title: artifact.title,
    description: artifact.description,
    author: artifact.author,
    createdAt: artifact.createdAt,
    visibility: artifact.visibility,
    kind: artifact.kind,
    tags: artifact.tags,
    source: artifact.source,
  };
}

function mapArtifactRow(
  artifact: typeof artifacts.$inferSelect,
): ArtifactDetails {
  return {
    id: artifact.id,
    slug: artifact.slug,
    ownerUserId: artifact.ownerUserId ?? undefined,
    currentRevisionId: artifact.currentRevisionId,
    metadata: mapArtifactMetadata(artifact),
  };
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const { html: _html, ...revisionOutlineColumns } =
  getTableColumns(artifactRevisions);

function mapRevisionRow(
  revision: Omit<typeof artifactRevisions.$inferSelect, 'html'>,
): ArtifactRevisionOutline {
  return {
    id: revision.id,
    version: revision.version,
    summary: revision.summary,
    htmlObjectKey: revision.htmlObjectKey ?? undefined,
    createdAt: revision.createdAt,
    author: revision.author,
    changeRequestIds: revision.changeRequestIds,
  };
}

async function mapArtifactRows(
  artifactRows: (typeof artifacts.$inferSelect)[],
  revisionRows: (typeof artifactRevisions.$inferSelect)[],
): Promise<Artifact[]> {
  return Promise.all(
    artifactRows.map(async (artifact) => ({
      ...mapArtifactRow(artifact),
      revisions: await Promise.all(
        revisionRows
          .filter((revision) => revision.artifactId === artifact.id)
          .sort((a, b) => a.version - b.version)
          .map<Promise<ArtifactRevision>>(async (revision) => ({
            ...mapRevisionRow(revision),
            html: await readRevisionHtml(revision),
          })),
      ),
    })),
  );
}

function mapThreadRows(
  threadRows: (typeof reviewThreads.$inferSelect)[],
  commentRows: (typeof reviewComments.$inferSelect)[],
): ReviewThread[] {
  return threadRows.map((thread) => ({
    id: thread.id,
    artifactId: thread.artifactId,
    revisionId: thread.revisionId,
    status: thread.status,
    title: thread.title,
    anchor: thread.anchor ?? undefined,
    requestedChange: thread.requestedChange ?? undefined,
    comments: commentRows
      .filter((comment) => comment.threadId === thread.id)
      .map<ReviewComment>((comment) => ({
        id: comment.id,
        body: comment.body,
        author: comment.author,
        createdAt: comment.createdAt,
        role: comment.role,
      })),
  }));
}

export async function createApiKey(
  input: CreateApiKeyInput,
): Promise<CreatedApiKey> {
  if (!isDatabaseConfigured()) {
    throw new Error('DATABASE_URL is required to create API keys.');
  }

  const token = createApiKeyToken();
  const now = new Date().toISOString();
  const row = {
    id: `api-key-${randomUUID()}`,
    userId: input.userId,
    name: input.name.trim(),
    keyPrefix: token.slice(0, 18),
    keyHash: hashApiKey(token),
    createdAt: now,
    lastUsedAt: null,
    revokedAt: null,
  };

  await getDb().insert(apiKeys).values(row);

  return {
    apiKey: mapApiKeyRow(row),
    token,
  };
}

export async function listApiKeys(userId: string): Promise<ApiKey[]> {
  if (!isDatabaseConfigured()) {
    return [];
  }

  const rows = await getDb()
    .select()
    .from(apiKeys)
    .where(eq(apiKeys.userId, userId));

  return rows.map(mapApiKeyRow);
}

export async function revokeApiKey(input: {
  apiKeyId: string;
  userId: string;
}): Promise<ApiKey | undefined> {
  if (!isDatabaseConfigured()) {
    return undefined;
  }

  const revokedAt = new Date().toISOString();
  await getDb()
    .update(apiKeys)
    .set({ revokedAt })
    .where(
      and(eq(apiKeys.id, input.apiKeyId), eq(apiKeys.userId, input.userId)),
    );

  const rows = await getDb()
    .select()
    .from(apiKeys)
    .where(
      and(eq(apiKeys.id, input.apiKeyId), eq(apiKeys.userId, input.userId)),
    )
    .limit(1);

  return rows[0] ? mapApiKeyRow(rows[0]) : undefined;
}

/**
 * Revokes every API key, disconnects every app, and drops CLI logins that could
 * still create a key. Password resets use this so that whoever had the account
 * loses access.
 */
export async function revokeAllApiAccess(userId: string) {
  if (!isDatabaseConfigured()) {
    return;
  }

  const db = getDb();

  await db
    .delete(cliDeviceLogins)
    .where(
      and(
        eq(cliDeviceLogins.approvedUserId, userId),
        isNull(cliDeviceLogins.consumedAt),
      ),
    );
  await db
    .update(apiKeys)
    .set({ revokedAt: new Date().toISOString() })
    .where(and(eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)));
  await disconnectAllApps(userId);
}

export async function verifyApiKey(
  token: string,
): Promise<ApiKeyPrincipal | undefined> {
  if (!isDatabaseConfigured() || !token.startsWith(apiKeyTokenPrefix)) {
    return undefined;
  }

  const [row] = await getDb()
    .select({
      apiKeyId: apiKeys.id,
      userId: apiKeys.userId,
      name: apiKeys.name,
      userName: user.name,
      lastUsedAt: apiKeys.lastUsedAt,
      revokedAt: apiKeys.revokedAt,
      email: user.email,
      emailVerified: user.emailVerified,
    })
    .from(apiKeys)
    .innerJoin(user, eq(user.id, apiKeys.userId))
    .where(eq(apiKeys.keyHash, hashApiKey(token)))
    .limit(1);

  if (!row || row.revokedAt) {
    return undefined;
  }

  // A busy agent would otherwise write to its key on every request.
  if (
    !row.lastUsedAt ||
    Date.now() - Date.parse(row.lastUsedAt) > lastUsedPrecisionMs
  ) {
    await getDb()
      .update(apiKeys)
      .set({ lastUsedAt: new Date().toISOString() })
      .where(eq(apiKeys.id, row.apiKeyId));
  }

  return {
    apiKeyId: row.apiKeyId,
    userId: row.userId,
    name: row.name,
    userName: row.userName,
    email: row.email,
    emailVerified: row.emailVerified,
  };
}

export async function createCliLoginRequest(): Promise<CliLoginRequest> {
  const deviceCode = createCliDeviceCode();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + cliLoginTtlMs).toISOString();
  const row = {
    id: `cli-login-${randomUUID()}`,
    deviceCodeHash: hashCliDeviceCode(deviceCode),
    userCode: createCliUserCode(),
    createdAt: now.toISOString(),
    expiresAt,
    approvedUserId: null,
    approvedAt: null,
    consumedAt: null,
  };

  await getDb().insert(cliDeviceLogins).values(row);

  return {
    deviceCode,
    userCode: row.userCode,
    expiresAt,
    intervalSeconds: cliLoginIntervalSeconds,
  };
}

export async function approveCliLoginRequest(input: {
  userCode: string;
  userId: string;
}): Promise<CliLoginApproval> {
  const normalizedUserCode = input.userCode.trim().toUpperCase();

  const rows = await getDb()
    .select()
    .from(cliDeviceLogins)
    .where(eq(cliDeviceLogins.userCode, normalizedUserCode))
    .limit(1);
  const pendingLogin = rows[0];

  if (!pendingLogin) {
    return { userCode: normalizedUserCode, status: 'not-found' };
  }

  if (pendingLogin.consumedAt) {
    return { userCode: normalizedUserCode, status: 'already-consumed' };
  }

  if (isExpired(pendingLogin.expiresAt)) {
    return { userCode: normalizedUserCode, status: 'expired' };
  }

  // The first approval counts. Otherwise someone who sees the code could
  // connect this CLI to their own account instead.
  const approvedRows = await getDb()
    .update(cliDeviceLogins)
    .set({
      approvedAt: new Date().toISOString(),
      approvedUserId: input.userId,
    })
    .where(
      and(
        eq(cliDeviceLogins.id, pendingLogin.id),
        or(
          isNull(cliDeviceLogins.approvedUserId),
          eq(cliDeviceLogins.approvedUserId, input.userId),
        ),
      ),
    )
    .returning({ id: cliDeviceLogins.id });

  return {
    userCode: normalizedUserCode,
    status: approvedRows.length ? 'approved' : 'already-consumed',
  };
}

export async function pollCliLoginRequest(
  deviceCode: string,
): Promise<CliLoginPollResult> {
  const deviceCodeHash = hashCliDeviceCode(deviceCode);

  const rows = await getDb()
    .select()
    .from(cliDeviceLogins)
    .where(eq(cliDeviceLogins.deviceCodeHash, deviceCodeHash))
    .limit(1);
  const pendingLogin = rows[0];

  if (!pendingLogin) {
    return { status: 'not-found' };
  }

  if (pendingLogin.consumedAt) {
    return { status: 'already-consumed' };
  }

  if (isExpired(pendingLogin.expiresAt)) {
    return { status: 'expired' };
  }

  if (!pendingLogin.approvedUserId) {
    return { status: 'pending' };
  }

  // Only the poll that consumes the login may create a key.
  const consumedRows = await getDb()
    .update(cliDeviceLogins)
    .set({ consumedAt: new Date().toISOString() })
    .where(
      and(
        eq(cliDeviceLogins.id, pendingLogin.id),
        isNull(cliDeviceLogins.consumedAt),
      ),
    )
    .returning({ id: cliDeviceLogins.id });

  if (!consumedRows.length) {
    return { status: 'already-consumed' };
  }

  const { apiKey, token } = await createApiKey({
    userId: pendingLogin.approvedUserId,
    name: 'docscn CLI',
  });

  return { status: 'approved', apiKey, token };
}

function buildListArtifactsVisibilityFilter(
  options: ArtifactAccessContext,
  sharedArtifactIds: Set<string>,
) {
  const conditions = [eq(artifacts.visibility, 'public')];

  if (options.viewerUserId) {
    conditions.push(eq(artifacts.ownerUserId, options.viewerUserId));
  }

  if (options.includeUnlisted) {
    conditions.push(eq(artifacts.visibility, 'unlisted'));
  }

  if (sharedArtifactIds.size > 0) {
    conditions.push(
      and(
        eq(artifacts.visibility, 'private'),
        inArray(artifacts.id, [...sharedArtifactIds]),
      )!,
    );
  }

  return or(...conditions)!;
}

/** Lists artifacts without HTML, which can add up to many megabytes. */
export async function listArtifacts(
  options: ArtifactAccessOptions = {},
): Promise<ArtifactOutline[]> {
  const sharedArtifactIds = await getSharedArtifactIds(options.viewerEmail);
  const accessContext: ArtifactAccessContext = {
    ...options,
    sharedArtifactIds,
  };

  if (!isDatabaseConfigured()) {
    return [...runtimeArtifacts, ...getMockArtifacts()]
      .filter((artifact) => canViewArtifact(artifact, accessContext))
      .map(toArtifactOutline);
  }

  const db = getDb();
  const visibleArtifactRows = await db
    .select()
    .from(artifacts)
    .where(
      buildListArtifactsVisibilityFilter(accessContext, sharedArtifactIds),
    );

  if (!visibleArtifactRows.length) {
    return [];
  }

  const revisionRows = await db
    .select(revisionOutlineColumns)
    .from(artifactRevisions)
    .where(
      inArray(
        artifactRevisions.artifactId,
        visibleArtifactRows.map((artifact) => artifact.id),
      ),
    )
    .orderBy(artifactRevisions.version);
  const revisionsByArtifact = new Map<string, ArtifactRevisionOutline[]>();

  for (const row of revisionRows) {
    const revisions = revisionsByArtifact.get(row.artifactId) ?? [];
    revisions.push(mapRevisionRow(row));
    revisionsByArtifact.set(row.artifactId, revisions);
  }

  return visibleArtifactRows.map((artifact) => ({
    ...mapArtifactRow(artifact),
    revisions: revisionsByArtifact.get(artifact.id) ?? [],
  }));
}

/** Artifacts the user owns or was invited to, newest first, without HTML. */
export async function listWorkspaceArtifacts(viewer: {
  userId: string;
  email?: string | null;
}): Promise<ArtifactSummary[]> {
  const sharedArtifactIds = await getSharedArtifactIds(viewer.email);

  if (!isDatabaseConfigured()) {
    return runtimeArtifacts
      .filter(
        (artifact) =>
          artifact.ownerUserId === viewer.userId ||
          sharedArtifactIds.has(artifact.id),
      )
      .map((artifact) => ({
        id: artifact.id,
        slug: artifact.slug,
        metadata: artifact.metadata,
        revisionCount: artifact.revisions.length,
        openThreadCount: runtimeThreads.filter(
          (thread) =>
            thread.artifactId === artifact.id && thread.status !== 'resolved',
        ).length,
        isOwner: artifact.ownerUserId === viewer.userId,
      }));
  }

  const isOwned = eq(artifacts.ownerUserId, viewer.userId);
  const rows = await getDb()
    .select({
      artifact: artifacts,
      revisionCount: count(artifactRevisions.id),
      openThreadCount: getDb().$count(
        reviewThreads,
        and(
          eq(reviewThreads.artifactId, artifacts.id),
          ne(reviewThreads.status, 'resolved'),
        ),
      ),
    })
    .from(artifacts)
    .leftJoin(artifactRevisions, eq(artifactRevisions.artifactId, artifacts.id))
    .where(
      sharedArtifactIds.size > 0
        ? or(isOwned, inArray(artifacts.id, [...sharedArtifactIds]))
        : isOwned,
    )
    .groupBy(artifacts.id)
    .orderBy(desc(artifacts.createdAt));

  return rows.map(({ artifact, revisionCount, openThreadCount }) => ({
    id: artifact.id,
    slug: artifact.slug,
    metadata: mapArtifactMetadata(artifact),
    revisionCount,
    openThreadCount,
    isOwner: artifact.ownerUserId === viewer.userId,
  }));
}

/** Finds an artifact that the viewer may open: in memory, or as its row. */
async function findVisibleArtifact(
  idOrSlug: string,
  options: ArtifactAccessOptions,
): Promise<
  { inMemory: Artifact } | { row: typeof artifacts.$inferSelect } | undefined
> {
  const runtimeArtifact = runtimeArtifacts.find(
    (artifact) => artifact.id === idOrSlug || artifact.slug === idOrSlug,
  );

  if (runtimeArtifact) {
    const runtimeShare = findRuntimeShare(
      runtimeArtifact.id,
      options.viewerEmail,
    );
    return canViewArtifact(runtimeArtifact, {
      includeUnlisted: true,
      ...options,
      sharedArtifactIds: runtimeShare
        ? new Set([runtimeArtifact.id])
        : undefined,
    })
      ? { inMemory: runtimeArtifact }
      : undefined;
  }

  if (!isDatabaseConfigured()) {
    const mockArtifact = getMockArtifactById(idOrSlug);
    const mockShare = mockArtifact
      ? findRuntimeShare(mockArtifact.id, options.viewerEmail)
      : undefined;
    return mockArtifact &&
      canViewArtifact(mockArtifact, {
        includeUnlisted: true,
        ...options,
        sharedArtifactIds: mockShare ? new Set([mockArtifact.id]) : undefined,
      })
      ? { inMemory: mockArtifact }
      : undefined;
  }

  const artifactRows = await getDb()
    .select()
    .from(artifacts)
    .where(or(eq(artifacts.id, idOrSlug), eq(artifacts.slug, idOrSlug)))
    .limit(1);
  const artifact = artifactRows[0];

  if (!artifact) {
    return undefined;
  }

  const share =
    artifact.visibility === 'private'
      ? await findArtifactShare(artifact.id, options.viewerEmail)
      : undefined;

  if (
    !canViewArtifactRow(artifact, {
      includeUnlisted: true,
      ...options,
      sharedArtifactIds: share ? new Set([artifact.id]) : undefined,
    })
  ) {
    return undefined;
  }

  return { row: artifact };
}

/** Loads the HTML of every revision. Prefer `findArtifactOutline` without it. */
export async function findArtifact(
  idOrSlug: string,
  options: ArtifactAccessOptions = { includeUnlisted: true },
): Promise<Artifact | undefined> {
  const found = await findVisibleArtifact(idOrSlug, options);

  if (!found) {
    return undefined;
  }

  if ('inMemory' in found) {
    return found.inMemory;
  }

  const revisionRows = await getDb()
    .select()
    .from(artifactRevisions)
    .where(eq(artifactRevisions.artifactId, found.row.id));

  return (await mapArtifactRows([found.row], revisionRows))[0];
}

/** Like `findArtifact`, but leaves out the revisions. */
export async function findArtifactDetails(
  idOrSlug: string,
  options: ArtifactAccessOptions = { includeUnlisted: true },
): Promise<ArtifactDetails | undefined> {
  const found = await findVisibleArtifact(idOrSlug, options);

  return (
    found && ('inMemory' in found ? found.inMemory : mapArtifactRow(found.row))
  );
}

/** Like `findArtifact`, but reads no HTML from the database or storage. */
export async function findArtifactOutline(
  idOrSlug: string,
  options: ArtifactAccessOptions = { includeUnlisted: true },
): Promise<ArtifactOutline | undefined> {
  const found = await findVisibleArtifact(idOrSlug, options);

  if (!found) {
    return undefined;
  }

  if ('inMemory' in found) {
    return found.inMemory;
  }

  const revisionRows = await getDb()
    .select(revisionOutlineColumns)
    .from(artifactRevisions)
    .where(eq(artifactRevisions.artifactId, found.row.id))
    .orderBy(artifactRevisions.version);

  return {
    ...mapArtifactRow(found.row),
    revisions: revisionRows.map(mapRevisionRow),
  };
}

/** One revision with its HTML. The caller checks access to the artifact. */
export async function getArtifactRevision(
  artifactId: string,
  revisionId: string,
): Promise<ArtifactRevision | undefined> {
  if (!isDatabaseConfigured()) {
    const artifact =
      runtimeArtifacts.find((candidate) => candidate.id === artifactId) ??
      getMockArtifactById(artifactId);

    return artifact?.revisions.find((revision) => revision.id === revisionId);
  }

  const [row] = await getDb()
    .select()
    .from(artifactRevisions)
    .where(
      and(
        eq(artifactRevisions.id, revisionId),
        eq(artifactRevisions.artifactId, artifactId),
      ),
    )
    .limit(1);

  return row
    ? { ...mapRevisionRow(row), html: await readRevisionHtml(row) }
    : undefined;
}

export async function getArtifactAccessRole(
  artifact: ArtifactOutline,
  options: ArtifactAccessOptions = {},
): Promise<ArtifactAccessRole | undefined> {
  if (artifact.ownerUserId && artifact.ownerUserId === options.viewerUserId) {
    return 'owner';
  }

  const share = await findArtifactShare(artifact.id, options.viewerEmail);

  if (share) {
    return share.role;
  }

  if (
    artifact.metadata.visibility === 'public' ||
    (artifact.metadata.visibility === 'unlisted' &&
      options.includeUnlisted === true)
  ) {
    return 'viewer';
  }

  return undefined;
}

export async function canCommentOnArtifact(
  artifact: ArtifactOutline,
  options: ArtifactAccessOptions = {},
) {
  if (!options.viewerUserId) {
    return false;
  }

  const role = await getArtifactAccessRole(artifact, options);

  if (role === 'owner' || role === 'commenter') {
    return true;
  }

  return role === 'viewer' && artifact.metadata.visibility !== 'private';
}

export async function listArtifactShares(
  artifactId: string,
): Promise<ArtifactShare[]> {
  if (!isDatabaseConfigured()) {
    return runtimeArtifactShares.filter(
      (share) => share.artifactId === artifactId,
    );
  }

  const rows = await getDb()
    .select()
    .from(artifactShares)
    .where(eq(artifactShares.artifactId, artifactId));

  return rows.map(mapArtifactShareRow);
}

export async function upsertArtifactShare(input: {
  artifactId: string;
  email: string;
  role: ArtifactShareRole;
  invitedByUserId?: string | null;
}): Promise<ArtifactShare> {
  const email = normalizeShareEmail(input.email);

  if (!email) {
    throw new Error('Share email is required.');
  }

  if (!isArtifactShareRole(input.role)) {
    throw new Error('Invalid artifact share role.');
  }

  const now = new Date().toISOString();

  if (!isDatabaseConfigured()) {
    const existing = runtimeArtifactShares.find(
      (share) => share.artifactId === input.artifactId && share.email === email,
    );

    if (existing) {
      existing.role = input.role;
      return existing;
    }

    const share: ArtifactShare = {
      id: `share-${randomUUID()}`,
      artifactId: input.artifactId,
      email,
      role: input.role,
      createdAt: now,
      invitedByUserId: input.invitedByUserId ?? undefined,
    };
    runtimeArtifactShares.push(share);
    return share;
  }

  const row = {
    id: `share-${randomUUID()}`,
    artifactId: input.artifactId,
    email,
    role: input.role,
    createdAt: now,
    invitedByUserId: input.invitedByUserId ?? null,
  };

  await getDb()
    .insert(artifactShares)
    .values(row)
    .onConflictDoUpdate({
      target: [artifactShares.artifactId, artifactShares.email],
      set: {
        role: input.role,
        invitedByUserId: input.invitedByUserId ?? null,
      },
    });

  const share = await findArtifactShare(input.artifactId, email);

  if (!share) {
    throw new Error('Artifact share was not saved.');
  }

  return share;
}

export async function removeArtifactShare(input: {
  artifactId: string;
  email: string;
}): Promise<boolean> {
  const email = normalizeShareEmail(input.email);

  if (!email) {
    return false;
  }

  if (!isDatabaseConfigured()) {
    const index = runtimeArtifactShares.findIndex(
      (share) => share.artifactId === input.artifactId && share.email === email,
    );

    if (index === -1) {
      return false;
    }

    runtimeArtifactShares.splice(index, 1);
    return true;
  }

  const deleted = await getDb()
    .delete(artifactShares)
    .where(
      and(
        eq(artifactShares.artifactId, input.artifactId),
        eq(artifactShares.email, email),
      ),
    )
    .returning({ id: artifactShares.id });

  return deleted.length > 0;
}

/** Renaming keeps the slug, so links to the artifact do not break. */
export async function updateArtifact(input: {
  artifactId: string;
  title?: string;
  visibility?: ArtifactVisibility;
}): Promise<Artifact | undefined> {
  if (!isDatabaseConfigured()) {
    const artifact = runtimeArtifacts.find(
      (candidate) => candidate.id === input.artifactId,
    );

    if (!artifact) {
      return undefined;
    }

    artifact.metadata.title = input.title ?? artifact.metadata.title;
    artifact.metadata.visibility =
      input.visibility ?? artifact.metadata.visibility;
    return artifact;
  }

  await getDb()
    .update(artifacts)
    .set({ title: input.title, visibility: input.visibility })
    .where(eq(artifacts.id, input.artifactId));

  const [artifactRow] = await getDb()
    .select()
    .from(artifacts)
    .where(eq(artifacts.id, input.artifactId))
    .limit(1);

  if (!artifactRow) {
    return undefined;
  }

  const revisionRows = await getDb()
    .select()
    .from(artifactRevisions)
    .where(eq(artifactRevisions.artifactId, input.artifactId));

  return (await mapArtifactRows([artifactRow], revisionRows))[0];
}

function removeWhere<T>(items: T[], matches: (item: T) => boolean) {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    if (matches(items[index] as T)) {
      items.splice(index, 1);
    }
  }
}

/** Permanently deletes an artifact with its revisions, reviews, and shares. */
export async function deleteArtifact(artifactId: string): Promise<boolean> {
  if (!isDatabaseConfigured()) {
    const exists = runtimeArtifacts.some(({ id }) => id === artifactId);

    removeWhere(runtimeArtifacts, ({ id }) => id === artifactId);
    removeWhere(runtimeThreads, (thread) => thread.artifactId === artifactId);
    removeWhere(
      runtimeArtifactClaims,
      (claim) => claim.artifactId === artifactId,
    );
    removeWhere(
      runtimeArtifactShares,
      (share) => share.artifactId === artifactId,
    );
    return exists;
  }

  const deleted = await getDb().transaction(async (tx) => {
    // Lock the artifact so a simultaneous revision cannot add a key we miss.
    const [artifact] = await tx
      .select({ id: artifacts.id })
      .from(artifacts)
      .where(eq(artifacts.id, artifactId))
      .for('update');

    if (!artifact) {
      return undefined;
    }

    const revisions = await tx
      .select({ htmlObjectKey: artifactRevisions.htmlObjectKey })
      .from(artifactRevisions)
      .where(eq(artifactRevisions.artifactId, artifactId));

    const blobs = await tx
      .selectDistinct({ id: siteFiles.blobId })
      .from(siteFiles)
      .innerJoin(
        artifactRevisions,
        eq(artifactRevisions.id, siteFiles.revisionId),
      )
      .where(eq(artifactRevisions.artifactId, artifactId));

    await tx.delete(artifacts).where(eq(artifacts.id, artifactId));

    // The owner's other docs sites may use the same files.
    const deletedBlobs = blobs.length
      ? await tx
          .delete(siteBlobs)
          .where(
            and(
              inArray(
                siteBlobs.id,
                blobs.map((blob) => blob.id),
              ),
              notExists(
                tx
                  .select({ id: siteFiles.blobId })
                  .from(siteFiles)
                  .where(eq(siteFiles.blobId, siteBlobs.id)),
              ),
            ),
          )
          .returning({ objectKey: siteBlobs.objectKey })
      : [];

    return [
      ...revisions.map((revision) => revision.htmlObjectKey),
      ...deletedBlobs.map((blob) => blob.objectKey),
    ].filter((key) => key !== null);
  });

  if (!deleted) {
    return false;
  }

  await deleteStoredObjects(deleted);
  return true;
}

export async function listReviewThreads(
  artifactId: string,
): Promise<ReviewThread[]> {
  if (!isDatabaseConfigured()) {
    return [
      ...runtimeThreads.filter((thread) => thread.artifactId === artifactId),
      ...getMockReviewThreads(artifactId),
    ];
  }

  const db = getDb();
  const [threadRows, commentRows] = await Promise.all([
    db
      .select()
      .from(reviewThreads)
      .where(eq(reviewThreads.artifactId, artifactId)),
    db
      .select(getTableColumns(reviewComments))
      .from(reviewComments)
      .innerJoin(reviewThreads, eq(reviewThreads.id, reviewComments.threadId))
      .where(eq(reviewThreads.artifactId, artifactId))
      .orderBy(reviewComments.createdAt),
  ]);

  return mapThreadRows(threadRows, commentRows);
}

export async function publishArtifact(
  input: CreateArtifactInput,
  { htmlStorageLimitBytes }: { htmlStorageLimitBytes: number },
): Promise<{
  artifact: Artifact;
  result: PublishResult;
}> {
  const artifact = createPublishedArtifact(input);
  const revision = artifact.revisions[0];
  const claimToken = input.ownerUserId ? undefined : createClaimToken();

  if (!revision) {
    throw new Error('Published artifact must include an initial revision.');
  }

  if (!isDatabaseConfigured()) {
    runtimeArtifacts.unshift(artifact);
    if (claimToken) {
      runtimeArtifactClaims.push({
        artifactId: artifact.id,
        claimTokenHash: hashClaimToken(claimToken),
        createdAt: artifact.metadata.createdAt,
        expiresAt: getAnonymousClaimExpiresAt(artifact.metadata.createdAt),
        claimedAt: null,
      });
    }

    return {
      artifact,
      result: {
        artifactId: artifact.id,
        slug: artifact.slug,
        url: `/artifacts/${artifact.slug}`,
        revisionId: revision.id,
        claimToken,
      },
    };
  }

  const htmlBytes = Buffer.byteLength(revision.html);
  const storedRevision = await storeRevisionHtml({
    artifactId: artifact.id,
    revisionId: revision.id,
    html: revision.html,
  });

  revision.htmlObjectKey = storedRevision.htmlObjectKey;
  await saveStoredHtml(storedRevision.htmlObjectKey, async (tx) => {
    if (artifact.ownerUserId) {
      await checkHtmlStorage(tx, {
        ownerUserId: artifact.ownerUserId,
        htmlBytes,
        limitBytes: htmlStorageLimitBytes,
      });
    }

    await tx.insert(artifacts).values({
      id: artifact.id,
      slug: artifact.slug,
      title: artifact.metadata.title,
      description: artifact.metadata.description,
      author: artifact.metadata.author,
      createdAt: artifact.metadata.createdAt,
      visibility: artifact.metadata.visibility,
      kind: artifact.metadata.kind,
      tags: artifact.metadata.tags,
      source: artifact.metadata.source,
      currentRevisionId: artifact.currentRevisionId,
      ownerUserId: artifact.ownerUserId,
    });
    await tx.insert(artifactRevisions).values({
      id: revision.id,
      artifactId: artifact.id,
      version: revision.version,
      summary: revision.summary,
      html: storedRevision.html,
      htmlObjectKey: storedRevision.htmlObjectKey,
      htmlBytes,
      createdAt: revision.createdAt,
      author: revision.author,
      changeRequestIds: revision.changeRequestIds,
    });
    if (claimToken) {
      await tx.insert(artifactClaims).values({
        artifactId: artifact.id,
        claimTokenHash: hashClaimToken(claimToken),
        createdAt: artifact.metadata.createdAt,
        expiresAt: getAnonymousClaimExpiresAt(artifact.metadata.createdAt),
        claimedAt: null,
      });
    }
  });

  return {
    artifact,
    result: {
      artifactId: artifact.id,
      slug: artifact.slug,
      url: `/artifacts/${artifact.slug}`,
      revisionId: revision.id,
      claimToken,
    },
  };
}

export async function claimAnonymousArtifacts(
  input: ClaimArtifactsInput,
): Promise<ClaimArtifactsResult> {
  const result: ClaimArtifactsResult = {
    claimed: [],
    skipped: [],
  };
  const nowDate = new Date();
  const now = nowDate.toISOString();
  const nowMs = nowDate.getTime();

  if (!isDatabaseConfigured()) {
    for (const receipt of input.receipts) {
      const artifact = runtimeArtifacts.find(
        (candidate) => candidate.id === receipt.artifactId,
      );
      const claim = runtimeArtifactClaims.find(
        (candidate) => candidate.artifactId === receipt.artifactId,
      );

      if (!artifact) {
        result.skipped.push({
          artifactId: receipt.artifactId,
          reason: 'not-found',
        });
        continue;
      }

      if (artifact.ownerUserId) {
        result.skipped.push({
          artifactId: receipt.artifactId,
          reason: 'already-owned',
        });
        continue;
      }

      if (!claim) {
        result.skipped.push({
          artifactId: receipt.artifactId,
          reason: 'expired-token',
        });
        continue;
      }

      if (
        claim.claimedAt ||
        claim.claimTokenHash !== hashClaimToken(receipt.claimToken)
      ) {
        result.skipped.push({
          artifactId: receipt.artifactId,
          reason: 'invalid-token',
        });
        continue;
      }

      if (isExpired(claim.expiresAt, nowMs)) {
        result.skipped.push({
          artifactId: receipt.artifactId,
          reason: 'expired-token',
        });
        continue;
      }

      artifact.ownerUserId = input.userId;
      claim.claimedAt = now;
      result.claimed.push({
        artifactId: artifact.id,
        slug: artifact.slug,
      });
    }

    return result;
  }

  const db = getDb();

  for (const receipt of input.receipts) {
    const [artifact] = await db
      .select()
      .from(artifacts)
      .where(eq(artifacts.id, receipt.artifactId))
      .limit(1);
    const [claim] = await db
      .select()
      .from(artifactClaims)
      .where(eq(artifactClaims.artifactId, receipt.artifactId))
      .limit(1);

    if (!artifact) {
      result.skipped.push({
        artifactId: receipt.artifactId,
        reason: 'not-found',
      });
      continue;
    }

    if (artifact.ownerUserId) {
      result.skipped.push({
        artifactId: receipt.artifactId,
        reason: 'already-owned',
      });
      continue;
    }

    if (!claim) {
      result.skipped.push({
        artifactId: receipt.artifactId,
        reason: 'expired-token',
      });
      continue;
    }

    if (
      claim.claimedAt ||
      claim.claimTokenHash !== hashClaimToken(receipt.claimToken)
    ) {
      result.skipped.push({
        artifactId: receipt.artifactId,
        reason: 'invalid-token',
      });
      continue;
    }

    if (isExpired(claim.expiresAt, nowMs)) {
      result.skipped.push({
        artifactId: receipt.artifactId,
        reason: 'expired-token',
      });
      continue;
    }

    await db.transaction(async (tx) => {
      await tx
        .update(artifacts)
        .set({ ownerUserId: input.userId })
        .where(eq(artifacts.id, artifact.id));
      await tx
        .update(artifactClaims)
        .set({ claimedAt: now })
        .where(eq(artifactClaims.artifactId, artifact.id));
    });

    result.claimed.push({
      artifactId: artifact.id,
      slug: artifact.slug,
    });
  }

  return result;
}

export async function createReviewThread(
  input: CreateReviewThreadInput,
): Promise<ReviewThread> {
  const now = new Date().toISOString();
  const thread: ReviewThread = {
    id: `thread-${randomUUID()}`,
    artifactId: input.artifactId,
    revisionId: input.revisionId,
    status: input.status,
    title: input.title.trim(),
    requestedChange: input.requestedChange?.trim() || undefined,
    anchor: input.anchor,
    comments: [
      {
        id: `comment-${randomUUID()}`,
        body: input.body.trim(),
        author: createActorFromName(input.authorName, input.authorRole),
        createdAt: now,
        role: input.authorRole ?? 'human',
      },
    ],
  };

  if (!isDatabaseConfigured()) {
    runtimeThreads.unshift(thread);
    return thread;
  }

  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.insert(reviewThreads).values({
      id: thread.id,
      artifactId: thread.artifactId,
      revisionId: thread.revisionId,
      status: thread.status,
      title: thread.title,
      anchor: thread.anchor,
      requestedChange: thread.requestedChange,
    });

    const firstComment = thread.comments[0];
    if (firstComment) {
      await tx.insert(reviewComments).values({
        id: firstComment.id,
        threadId: thread.id,
        body: firstComment.body,
        author: firstComment.author,
        createdAt: firstComment.createdAt,
        role: firstComment.role,
        authorUserId: input.authorUserId,
      });
    }
  });

  return thread;
}

export async function createReviewComment(
  input: CreateReviewCommentInput,
): Promise<ReviewComment> {
  const comment: ReviewComment = {
    id: `comment-${randomUUID()}`,
    body: input.body.trim(),
    author: createActorFromName(input.authorName, input.role ?? 'human'),
    createdAt: new Date().toISOString(),
    role: input.role ?? 'human',
  };

  if (!isDatabaseConfigured()) {
    const thread =
      runtimeThreads.find((candidate) => candidate.id === input.threadId) ??
      getMockArtifacts()
        .flatMap((artifact) => getMockReviewThreads(artifact.id))
        .find((candidate) => candidate.id === input.threadId);
    thread?.comments.push(comment);
    return comment;
  }

  const db = getDb();
  await db.insert(reviewComments).values({
    id: comment.id,
    threadId: input.threadId,
    body: comment.body,
    author: comment.author,
    createdAt: comment.createdAt,
    role: comment.role,
    authorUserId: input.authorUserId,
  });

  return comment;
}

export async function updateReviewThreadStatus(
  input: UpdateReviewThreadStatusInput,
): Promise<ReviewThread | undefined> {
  if (!isDatabaseConfigured()) {
    const thread =
      runtimeThreads.find((candidate) => candidate.id === input.threadId) ??
      getMockArtifacts()
        .flatMap((artifact) => getMockReviewThreads(artifact.id))
        .find((candidate) => candidate.id === input.threadId);

    if (thread) {
      thread.status = input.status;
    }

    return thread;
  }

  const db = getDb();
  await db
    .update(reviewThreads)
    .set({ status: input.status })
    .where(eq(reviewThreads.id, input.threadId));

  const threadRows = await db
    .select()
    .from(reviewThreads)
    .where(eq(reviewThreads.id, input.threadId))
    .limit(1);
  const thread = threadRows[0];

  if (!thread) {
    return undefined;
  }

  const commentRows = await db
    .select()
    .from(reviewComments)
    .where(eq(reviewComments.threadId, input.threadId));

  return mapThreadRows([thread], commentRows)[0];
}

type DbTransaction = Parameters<
  Parameters<ReturnType<typeof getDb>['transaction']>[0]
>[0];

/** Numbers the revision, saves it, and makes it the current one. */
export async function insertNextRevision(
  tx: DbTransaction,
  artifactId: string,
  revision: ArtifactRevision,
  storedHtml: string,
) {
  // Lock the artifact so simultaneous revisions get different versions.
  await tx
    .select({ id: artifacts.id })
    .from(artifacts)
    .where(eq(artifacts.id, artifactId))
    .for('update');
  const [latest] = await tx
    .select({ version: max(artifactRevisions.version) })
    .from(artifactRevisions)
    .where(eq(artifactRevisions.artifactId, artifactId));

  revision.version = (latest?.version ?? 0) + 1;
  await tx.insert(artifactRevisions).values({
    id: revision.id,
    artifactId,
    version: revision.version,
    summary: revision.summary,
    html: storedHtml,
    htmlObjectKey: revision.htmlObjectKey,
    htmlBytes: Buffer.byteLength(revision.html),
    createdAt: revision.createdAt,
    author: revision.author,
    changeRequestIds: revision.changeRequestIds,
  });
  await tx
    .update(artifacts)
    .set({ currentRevisionId: revision.id })
    .where(eq(artifacts.id, artifactId));
}

export async function createArtifactRevision(
  input: SubmitRevisionInput,
  { htmlStorageLimitBytes }: { htmlStorageLimitBytes: number },
): Promise<ArtifactRevision | undefined> {
  const artifact = await findArtifactOutline(input.artifactId, {
    viewerUserId: input.actorUserId,
  });

  if (!artifact) {
    return undefined;
  }

  const revision: ArtifactRevision = {
    id: `revision-${randomUUID()}`,
    version:
      artifact.revisions.reduce(
        (highestVersion, current) => Math.max(highestVersion, current.version),
        0,
      ) + 1,
    summary: input.summary.trim(),
    html: input.html,
    createdAt: new Date().toISOString(),
    author: createActorFromName(
      input.authorName,
      input.source === 'web' ? 'human' : 'agent',
    ),
    changeRequestIds: input.resolvedThreadIds ?? [],
  };

  if (!isDatabaseConfigured()) {
    artifact.revisions.push(revision);
    artifact.currentRevisionId = revision.id;

    for (const thread of runtimeThreads) {
      if (
        thread.artifactId === artifact.id &&
        input.resolvedThreadIds?.includes(thread.id)
      ) {
        thread.status = 'resolved';
      }
    }

    for (const thread of getMockReviewThreads(artifact.id)) {
      if (input.resolvedThreadIds?.includes(thread.id)) {
        thread.status = 'resolved';
      }
    }

    return revision;
  }

  const storedRevision = await storeRevisionHtml({
    artifactId: artifact.id,
    revisionId: revision.id,
    html: revision.html,
  });

  revision.htmlObjectKey = storedRevision.htmlObjectKey;
  await saveStoredHtml(storedRevision.htmlObjectKey, async (tx) => {
    if (artifact.ownerUserId) {
      await checkHtmlStorage(tx, {
        ownerUserId: artifact.ownerUserId,
        htmlBytes: Buffer.byteLength(revision.html),
        limitBytes: htmlStorageLimitBytes,
      });
    }

    await insertNextRevision(tx, artifact.id, revision, storedRevision.html);

    if (input.resolvedThreadIds?.length) {
      await tx
        .update(reviewThreads)
        .set({ status: 'resolved' })
        .where(
          and(
            inArray(reviewThreads.id, input.resolvedThreadIds),
            eq(reviewThreads.artifactId, artifact.id),
          ),
        );
    }

    if (input.handoffId) {
      await completeHandoffWithRevision(tx, {
        artifactId: artifact.id,
        handoffId: input.handoffId,
        revisionId: revision.id,
        message: revision.summary,
      });
    }
  });

  return revision;
}

export async function findReviewThread(
  threadId: string,
): Promise<ReviewThread | undefined> {
  const runtimeThread = runtimeThreads.find((thread) => thread.id === threadId);

  if (runtimeThread) {
    return runtimeThread;
  }

  if (!isDatabaseConfigured()) {
    return getMockArtifacts()
      .flatMap((artifact) => getMockReviewThreads(artifact.id))
      .find((thread) => thread.id === threadId);
  }

  const db = getDb();
  const threadRows = await db
    .select()
    .from(reviewThreads)
    .where(eq(reviewThreads.id, threadId))
    .limit(1);
  const thread = threadRows[0];

  if (!thread) {
    return undefined;
  }

  const commentRows = await db
    .select()
    .from(reviewComments)
    .where(eq(reviewComments.threadId, threadId));

  return mapThreadRows([thread], commentRows)[0];
}

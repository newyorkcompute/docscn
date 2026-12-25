import { randomUUID } from 'node:crypto';
import { and, eq, inArray, lt, notExists, sql, sum } from 'drizzle-orm';
import type {
  Artifact,
  ArtifactRevision,
  ArtifactVisibility,
  IntegrationSource,
} from '@docscn/sdk';
import type { SitePage, SitePageSummary } from '@docscn/sites';
import { getArtifactStorage } from '@docscn/storage';
import { getDb } from './client';
import {
  createActorFromName,
  createPublishedArtifact,
  insertNextRevision,
} from './repository';
import {
  artifactRevisions,
  artifacts,
  siteBlobs,
  siteFiles,
  sitePages,
} from './schema';

const storageConcurrency = 16;
/** Uploads that no site uses yet may belong to a publish in progress. */
const unusedBlobGraceMs = 24 * 60 * 60 * 1000;

export interface SiteBlob {
  id: string;
  sha256: string;
  size: number;
  /** Where the content is stored, or null when it is in the database. */
  objectKey: string | null;
}

export interface SiteFileContent {
  sha256: string;
  bytes: Uint8Array;
}

export interface SiteContent {
  files: Array<{ path: string; blobId: string }>;
  pages: SitePage[];
}

type DbTransaction = Parameters<typeof insertNextRevision>[0];

export async function findSiteBlobs(
  ownerUserId: string,
  sha256s: string[],
): Promise<SiteBlob[]> {
  if (!sha256s.length) {
    return [];
  }

  return getDb()
    .select({
      id: siteBlobs.id,
      sha256: siteBlobs.sha256,
      size: siteBlobs.size,
      objectKey: siteBlobs.objectKey,
    })
    .from(siteBlobs)
    .where(
      and(
        eq(siteBlobs.ownerUserId, ownerUserId),
        inArray(siteBlobs.sha256, sha256s),
      ),
    );
}

async function getSiteStorageUsed(ownerUserId: string) {
  const [row] = await getDb()
    .select({ used: sum(siteBlobs.size) })
    .from(siteBlobs)
    .where(eq(siteBlobs.ownerUserId, ownerUserId));

  return Number(row?.used ?? 0);
}

async function deleteUnusedSiteBlobs(ownerUserId: string) {
  const db = getDb();
  const deleted = await db
    .delete(siteBlobs)
    .where(
      and(
        eq(siteBlobs.ownerUserId, ownerUserId),
        lt(
          siteBlobs.createdAt,
          new Date(Date.now() - unusedBlobGraceMs).toISOString(),
        ),
        notExists(
          db
            .select({ one: sql`1` })
            .from(siteFiles)
            .where(eq(siteFiles.blobId, siteBlobs.id)),
        ),
      ),
    )
    .returning({ objectKey: siteBlobs.objectKey });
  const storage = getArtifactStorage();

  for (const { objectKey } of deleted) {
    if (storage && objectKey) {
      await storage.deleteObject(objectKey);
    }
  }
}

async function forEachConcurrently<T>(
  items: T[],
  callback: (item: T) => Promise<void> | undefined,
) {
  const queue = [...items];

  await Promise.all(
    Array.from({ length: storageConcurrency }, async () => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        await callback(item);
      }
    }),
  );
}

/** Returns false when the owner has no storage left for these files. */
export async function saveSiteBlobs(input: {
  ownerUserId: string;
  blobs: Array<{ sha256: string; bytes: Uint8Array }>;
  storageLimitBytes: number;
}): Promise<boolean> {
  const { ownerUserId, storageLimitBytes } = input;
  const blobs = new Map(input.blobs.map((blob) => [blob.sha256, blob.bytes]));

  for (const { sha256 } of await findSiteBlobs(ownerUserId, [
    ...blobs.keys(),
  ])) {
    blobs.delete(sha256);
  }

  if (!blobs.size) {
    return true;
  }

  const newBytes = [...blobs.values()].reduce(
    (total, bytes) => total + bytes.length,
    0,
  );
  const hasRoom = async () =>
    (await getSiteStorageUsed(ownerUserId)) + newBytes <= storageLimitBytes;

  if (!(await hasRoom())) {
    await deleteUnusedSiteBlobs(ownerUserId);

    if (!(await hasRoom())) {
      return false;
    }
  }

  const storage = getArtifactStorage();
  const rows = [...blobs].map(([sha256, bytes]) => {
    const id = `blob-${randomUUID()}`;

    return {
      id,
      sha256,
      bytes,
      objectKey: storage ? `site-blobs/${id}` : null,
    };
  });

  if (storage) {
    await forEachConcurrently(rows, ({ objectKey, bytes }) =>
      objectKey ? storage.putBytes(objectKey, bytes) : undefined,
    );
  }

  const inserted = await getDb()
    .insert(siteBlobs)
    .values(
      rows.map(({ id, sha256, bytes, objectKey }) => ({
        id,
        ownerUserId,
        sha256,
        size: bytes.length,
        content: storage ? null : bytes,
        objectKey,
        createdAt: new Date().toISOString(),
      })),
    )
    .onConflictDoNothing()
    .returning({ id: siteBlobs.id });

  if (storage && inserted.length < rows.length) {
    const insertedIds = new Set(inserted.map((row) => row.id));

    // Another upload of the same file finished first.
    await forEachConcurrently(rows, ({ id, objectKey }) =>
      objectKey && !insertedIds.has(id)
        ? storage.deleteObject(objectKey)
        : undefined,
    );
  }

  return true;
}

async function readBlobContent(row: {
  content: Uint8Array | null;
  objectKey: string | null;
}) {
  if (!row.objectKey) {
    return row.content ?? new Uint8Array();
  }

  const storage = getArtifactStorage();

  if (!storage) {
    throw new Error('S3_* variables are required to read this site file.');
  }

  return storage.getBytes(row.objectKey);
}

/**
 * Reads the files at the same time, with at most one query. Returns the contents
 * by blob id.
 */
export async function readSiteBlobs(
  blobs: SiteBlob[],
): Promise<Map<string, Uint8Array>> {
  const idsInDatabase = blobs
    .filter((blob) => !blob.objectKey)
    .map((blob) => blob.id);
  const rows = idsInDatabase.length
    ? await getDb()
        .select({ id: siteBlobs.id, content: siteBlobs.content })
        .from(siteBlobs)
        .where(inArray(siteBlobs.id, idsInDatabase))
    : [];
  const contents = new Map(rows.map((row) => [row.id, row.content]));

  return new Map(
    await Promise.all(
      blobs.map(async ({ id, objectKey }) => {
        if (!objectKey && !contents.has(id)) {
          throw new Error(`Site blob ${id} was not found.`);
        }

        const content = contents.get(id) ?? null;

        return [id, await readBlobContent({ content, objectKey })] as const;
      }),
    ),
  );
}

async function insertSiteContent(
  tx: DbTransaction,
  revisionId: string,
  { files, pages }: SiteContent,
) {
  await tx
    .insert(siteFiles)
    .values(files.map((file) => ({ ...file, revisionId })));
  await tx
    .insert(sitePages)
    .values(pages.map((page) => ({ ...page, revisionId })));
}

export async function publishSite(
  input: SiteContent & {
    title: string;
    description: string;
    visibility: ArtifactVisibility;
    authorName: string;
    ownerUserId: string;
    source: IntegrationSource;
  },
): Promise<{ artifact: Artifact; revision: ArtifactRevision }> {
  const artifact = createPublishedArtifact({
    ...input,
    html: '',
    kind: 'docs-site',
  });
  const revision = artifact.revisions[0] as ArtifactRevision;

  await getDb().transaction(async (tx) => {
    await tx.insert(artifacts).values({
      ...artifact.metadata,
      id: artifact.id,
      slug: artifact.slug,
      currentRevisionId: revision.id,
      ownerUserId: input.ownerUserId,
    });
    await tx
      .insert(artifactRevisions)
      .values({ ...revision, artifactId: artifact.id });
    await insertSiteContent(tx, revision.id, input);
  });

  return { artifact, revision };
}

export async function reviseSite(
  input: SiteContent & {
    artifactId: string;
    summary: string;
    authorName: string;
    source: IntegrationSource;
  },
): Promise<ArtifactRevision> {
  const revision: ArtifactRevision = {
    id: `revision-${randomUUID()}`,
    version: 0,
    summary: input.summary.trim(),
    html: '',
    createdAt: new Date().toISOString(),
    author: createActorFromName(
      input.authorName,
      input.source === 'web' ? 'human' : 'agent',
    ),
    changeRequestIds: [],
  };

  await getDb().transaction(async (tx) => {
    await insertNextRevision(tx, input.artifactId, revision, '');
    await insertSiteContent(tx, revision.id, input);
  });

  return revision;
}

export async function listSitePages(
  revisionId: string,
): Promise<SitePageSummary[]> {
  const rows = await getDb()
    .select({
      path: sitePages.path,
      route: sitePages.route,
      title: sitePages.title,
      description: sitePages.description,
      order: sitePages.order,
    })
    .from(sitePages)
    .where(eq(sitePages.revisionId, revisionId));

  return rows.map((row) => ({
    ...row,
    description: row.description ?? undefined,
    order: row.order ?? undefined,
  }));
}

export async function listSiteSearchPages(
  revisionId: string,
): Promise<Array<Pick<SitePage, 'route' | 'title' | 'sections'>>> {
  return getDb()
    .select({
      route: sitePages.route,
      title: sitePages.title,
      sections: sitePages.sections,
    })
    .from(sitePages)
    .where(eq(sitePages.revisionId, revisionId));
}

export async function listSiteFilePaths(revisionId: string): Promise<string[]> {
  const rows = await getDb()
    .select({ path: siteFiles.path })
    .from(siteFiles)
    .where(eq(siteFiles.revisionId, revisionId));

  return rows.map((row) => row.path);
}

function isSiteFile(revisionId: string, path: string) {
  return and(eq(siteFiles.revisionId, revisionId), eq(siteFiles.path, path));
}

export async function readSiteFile(
  revisionId: string,
  path: string,
): Promise<SiteFileContent | undefined> {
  const [row] = await getDb()
    .select({
      sha256: siteBlobs.sha256,
      content: siteBlobs.content,
      objectKey: siteBlobs.objectKey,
    })
    .from(siteFiles)
    .innerJoin(siteBlobs, eq(siteBlobs.id, siteFiles.blobId))
    .where(isSiteFile(revisionId, path))
    .limit(1);

  return row && { sha256: row.sha256, bytes: await readBlobContent(row) };
}

/** Checks whether a file still has this content, without reading it. */
export async function isSiteFileUnchanged(
  revisionId: string,
  path: string,
  sha256: string,
): Promise<boolean> {
  const rows = await getDb()
    .select({ sha256: siteBlobs.sha256 })
    .from(siteFiles)
    .innerJoin(siteBlobs, eq(siteBlobs.id, siteFiles.blobId))
    .where(and(isSiteFile(revisionId, path), eq(siteBlobs.sha256, sha256)))
    .limit(1);

  return rows.length > 0;
}

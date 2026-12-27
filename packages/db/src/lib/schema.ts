import {
  boolean,
  customType,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type {
  Actor,
  AgentHandoffStatus,
  ArtifactKind,
  ArtifactVisibility,
  IntegrationSource,
  NotificationType,
  ReviewAnchor,
  ReviewThreadStatus,
} from '@docscn/sdk';
import type { SitePageSection } from '@docscn/sites';

const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({
  dataType: () => 'bytea',
});

export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull(),
  image: text('image'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
});

export const session = pgTable(
  'session',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    token: text('token').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [index('session_user_id_idx').on(table.userId)],
);

export const account = pgTable(
  'account',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', {
      withTimezone: true,
    }),
    scope: text('scope'),
    idToken: text('id_token'),
    password: text('password'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [index('account_user_id_idx').on(table.userId)],
);

export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }),
});

export const apiKeys = pgTable(
  'api_keys',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    keyPrefix: text('key_prefix').notNull(),
    keyHash: text('key_hash').notNull().unique(),
    createdAt: timestamp('created_at', {
      mode: 'string',
      withTimezone: true,
    }).notNull(),
    lastUsedAt: timestamp('last_used_at', {
      mode: 'string',
      withTimezone: true,
    }),
    revokedAt: timestamp('revoked_at', {
      mode: 'string',
      withTimezone: true,
    }),
  },
  (table) => [index('api_keys_user_id_idx').on(table.userId)],
);

export const cliDeviceLogins = pgTable('cli_device_logins', {
  id: text('id').primaryKey(),
  deviceCodeHash: text('device_code_hash').notNull().unique(),
  userCode: text('user_code').notNull().unique(),
  createdAt: timestamp('created_at', {
    mode: 'string',
    withTimezone: true,
  }).notNull(),
  expiresAt: timestamp('expires_at', {
    mode: 'string',
    withTimezone: true,
  }).notNull(),
  approvedUserId: text('approved_user_id').references(() => user.id, {
    onDelete: 'cascade',
  }),
  approvedAt: timestamp('approved_at', {
    mode: 'string',
    withTimezone: true,
  }),
  consumedAt: timestamp('consumed_at', {
    mode: 'string',
    withTimezone: true,
  }),
});

export const artifacts = pgTable(
  'artifacts',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    author: jsonb('author').$type<Actor>().notNull(),
    createdAt: timestamp('created_at', {
      mode: 'string',
      withTimezone: true,
    }).notNull(),
    visibility: text('visibility').$type<ArtifactVisibility>().notNull(),
    kind: text('kind').$type<ArtifactKind>().notNull(),
    tags: jsonb('tags').$type<string[]>().notNull(),
    source: text('source').$type<IntegrationSource>().notNull(),
    currentRevisionId: text('current_revision_id').notNull(),
    ownerUserId: text('owner_user_id').references(() => user.id, {
      onDelete: 'set null',
    }),
  },
  (table) => [index('artifacts_owner_user_id_idx').on(table.ownerUserId)],
);

export const artifactClaims = pgTable('artifact_claims', {
  artifactId: text('artifact_id')
    .primaryKey()
    .references(() => artifacts.id, { onDelete: 'cascade' }),
  claimTokenHash: text('claim_token_hash').notNull().unique(),
  createdAt: timestamp('created_at', {
    mode: 'string',
    withTimezone: true,
  }).notNull(),
  expiresAt: timestamp('expires_at', {
    mode: 'string',
    withTimezone: true,
  }).notNull(),
  claimedAt: timestamp('claimed_at', {
    mode: 'string',
    withTimezone: true,
  }),
});

export const artifactShares = pgTable(
  'artifact_shares',
  {
    id: text('id').primaryKey(),
    artifactId: text('artifact_id')
      .notNull()
      .references(() => artifacts.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    role: text('role').$type<'viewer' | 'commenter'>().notNull(),
    createdAt: timestamp('created_at', {
      mode: 'string',
      withTimezone: true,
    }).notNull(),
    invitedByUserId: text('invited_by_user_id').references(() => user.id, {
      onDelete: 'set null',
    }),
  },
  (table) => [
    uniqueIndex('artifact_shares_artifact_email_unique').on(
      table.artifactId,
      table.email,
    ),
    index('artifact_shares_email_idx').on(table.email),
  ],
);

export const artifactRevisions = pgTable(
  'artifact_revisions',
  {
    id: text('id').primaryKey(),
    artifactId: text('artifact_id')
      .notNull()
      .references(() => artifacts.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    summary: text('summary').notNull(),
    html: text('html').notNull(),
    htmlObjectKey: text('html_object_key'),
    createdAt: timestamp('created_at', {
      mode: 'string',
      withTimezone: true,
    }).notNull(),
    author: jsonb('author').$type<Actor>().notNull(),
    changeRequestIds: jsonb('change_request_ids').$type<string[]>().notNull(),
  },
  (table) => [index('artifact_revisions_artifact_id_idx').on(table.artifactId)],
);

/** File contents, stored once per owner however many revisions use them. */
export const siteBlobs = pgTable(
  'site_blobs',
  {
    id: text('id').primaryKey(),
    ownerUserId: text('owner_user_id').references(() => user.id, {
      onDelete: 'set null',
    }),
    sha256: text('sha256').notNull(),
    size: integer('size').notNull(),
    /** Null when the content is in object storage. */
    content: bytea('content'),
    objectKey: text('object_key'),
    createdAt: timestamp('created_at', {
      mode: 'string',
      withTimezone: true,
    }).notNull(),
  },
  (table) => [
    uniqueIndex('site_blobs_owner_sha256_unique').on(
      table.ownerUserId,
      table.sha256,
    ),
  ],
);

export const siteFiles = pgTable(
  'site_files',
  {
    revisionId: text('revision_id')
      .notNull()
      .references(() => artifactRevisions.id, { onDelete: 'cascade' }),
    path: text('path').notNull(),
    blobId: text('blob_id')
      .notNull()
      .references(() => siteBlobs.id),
  },
  (table) => [
    primaryKey({ columns: [table.revisionId, table.path] }),
    index('site_files_blob_idx').on(table.blobId),
  ],
);

export const sitePages = pgTable(
  'site_pages',
  {
    revisionId: text('revision_id')
      .notNull()
      .references(() => artifactRevisions.id, { onDelete: 'cascade' }),
    route: text('route').notNull(),
    path: text('path').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    order: doublePrecision('sort_order'),
    /** Search text, split by heading. */
    sections: jsonb('sections').$type<SitePageSection[]>().notNull(),
  },
  (table) => [primaryKey({ columns: [table.revisionId, table.route] })],
);

export const reviewThreads = pgTable(
  'review_threads',
  {
    id: text('id').primaryKey(),
    artifactId: text('artifact_id')
      .notNull()
      .references(() => artifacts.id, { onDelete: 'cascade' }),
    revisionId: text('revision_id')
      .notNull()
      .references(() => artifactRevisions.id, { onDelete: 'cascade' }),
    status: text('status').$type<ReviewThreadStatus>().notNull(),
    title: text('title').notNull(),
    anchor: jsonb('anchor').$type<ReviewAnchor>(),
    requestedChange: text('requested_change'),
  },
  (table) => [
    index('review_threads_artifact_id_idx').on(table.artifactId),
    index('review_threads_revision_id_idx').on(table.revisionId),
  ],
);

export const reviewComments = pgTable(
  'review_comments',
  {
    id: text('id').primaryKey(),
    threadId: text('thread_id')
      .notNull()
      .references(() => reviewThreads.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    author: jsonb('author').$type<Actor>().notNull(),
    createdAt: timestamp('created_at', {
      mode: 'string',
      withTimezone: true,
    }).notNull(),
    role: text('role').$type<Actor['role']>().notNull(),
    authorUserId: text('author_user_id').references(() => user.id, {
      onDelete: 'set null',
    }),
  },
  (table) => [index('review_comments_thread_id_idx').on(table.threadId)],
);

export const agentHandoffs = pgTable(
  'agent_handoffs',
  {
    id: text('id').primaryKey(),
    artifactId: text('artifact_id')
      .notNull()
      .references(() => artifacts.id, { onDelete: 'cascade' }),
    threadIds: jsonb('thread_ids').$type<string[]>().notNull(),
    status: text('status').$type<AgentHandoffStatus>().notNull(),
    requestedByUserId: text('requested_by_user_id').references(() => user.id, {
      onDelete: 'set null',
    }),
    agentName: text('agent_name'),
    message: text('message'),
    resultRevisionId: text('result_revision_id').references(
      () => artifactRevisions.id,
      { onDelete: 'set null' },
    ),
    createdAt: timestamp('created_at', {
      mode: 'string',
      withTimezone: true,
    }).notNull(),
    updatedAt: timestamp('updated_at', {
      mode: 'string',
      withTimezone: true,
    }).notNull(),
  },
  (table) => [
    index('agent_handoffs_artifact_idx').on(table.artifactId, table.createdAt),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    type: text('type').$type<NotificationType>().notNull(),
    artifactId: text('artifact_id')
      .notNull()
      .references(() => artifacts.id, { onDelete: 'cascade' }),
    threadId: text('thread_id').references(() => reviewThreads.id, {
      onDelete: 'cascade',
    }),
    actor: jsonb('actor').$type<Actor>().notNull(),
    excerpt: text('excerpt').notNull(),
    createdAt: timestamp('created_at', {
      mode: 'string',
      withTimezone: true,
    }).notNull(),
    readAt: timestamp('read_at', { mode: 'string', withTimezone: true }),
  },
  (table) => [
    index('notifications_user_idx').on(table.userId, table.createdAt),
  ],
);

/** Users without a row have the defaults. */
export const notificationPreferences = pgTable('notification_preferences', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  emailEnabled: boolean('email_enabled').notNull(),
});

/** Shared by all servers. Rows are deleted some time after `resetAt`. */
export const rateLimits = pgTable(
  'rate_limits',
  {
    /** SHA-256 of the limit's name and who it applies to. */
    key: text('key').primaryKey(),
    count: integer('count').notNull(),
    resetAt: timestamp('reset_at', {
      mode: 'string',
      withTimezone: true,
    }).notNull(),
  },
  (table) => [index('rate_limits_reset_at_idx').on(table.resetAt)],
);

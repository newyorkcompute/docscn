import { and, desc, eq } from 'drizzle-orm';
import { getDb, isDatabaseConfigured } from './client';
import {
  oauthAccessToken,
  oauthClient,
  oauthConsent,
  oauthRefreshToken,
  user,
} from './schema';

/** An app that a user let into their account through OAuth. */
export interface ConnectedApp {
  id: string;
  name: string;
  connectedAt: string;
}

export async function listConnectedApps(
  userId: string,
): Promise<ConnectedApp[]> {
  if (!isDatabaseConfigured()) {
    return [];
  }

  const rows = await getDb()
    .select({
      id: oauthConsent.id,
      name: oauthClient.name,
      connectedAt: oauthConsent.updatedAt,
    })
    .from(oauthConsent)
    .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
    .where(eq(oauthConsent.userId, userId))
    .orderBy(desc(oauthConsent.updatedAt));

  return rows.map((row) => ({
    id: row.id,
    name: row.name || 'Unnamed app',
    connectedAt: row.connectedAt.toISOString(),
  }));
}

/** Returns false when the user has no such connected app. */
export async function disconnectApp(input: { id: string; userId: string }) {
  if (!isDatabaseConfigured()) {
    return false;
  }

  return getDb().transaction(async (tx) => {
    const [consent] = await tx
      .delete(oauthConsent)
      .where(
        and(
          eq(oauthConsent.id, input.id),
          eq(oauthConsent.userId, input.userId),
        ),
      )
      .returning({ clientId: oauthConsent.clientId });

    if (!consent) {
      return false;
    }

    await tx
      .delete(oauthAccessToken)
      .where(
        and(
          eq(oauthAccessToken.userId, input.userId),
          eq(oauthAccessToken.clientId, consent.clientId),
        ),
      );
    await tx
      .delete(oauthRefreshToken)
      .where(
        and(
          eq(oauthRefreshToken.userId, input.userId),
          eq(oauthRefreshToken.clientId, consent.clientId),
        ),
      );

    return true;
  });
}

export async function disconnectAllApps(userId: string) {
  await getDb().transaction(async (tx) => {
    await tx.delete(oauthConsent).where(eq(oauthConsent.userId, userId));
    await tx
      .delete(oauthAccessToken)
      .where(eq(oauthAccessToken.userId, userId));
    await tx
      .delete(oauthRefreshToken)
      .where(eq(oauthRefreshToken.userId, userId));
  });
}

/**
 * The user behind an access token, or undefined once they disconnected the app.
 * Access tokens are signed and stay valid until they expire, so this is what
 * makes disconnecting take effect at once. A token from before the current
 * consent belongs to an earlier connection that was ended.
 */
export async function findConnectedAppUser(input: {
  userId: string;
  clientId: string;
  tokenIssuedAt: Date;
}) {
  if (!isDatabaseConfigured()) {
    return undefined;
  }

  const [row] = await getDb()
    .select({
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
      connectedAt: oauthConsent.createdAt,
    })
    .from(oauthConsent)
    .innerJoin(user, eq(user.id, oauthConsent.userId))
    .where(
      and(
        eq(oauthConsent.userId, input.userId),
        eq(oauthConsent.clientId, input.clientId),
      ),
    )
    .limit(1);

  return row && input.tokenIssuedAt >= row.connectedAt ? row : undefined;
}

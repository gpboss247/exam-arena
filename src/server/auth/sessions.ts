import { prisma } from "@/server/db";

import { SESSION_LIFETIME_MS, generateSessionToken, hashSessionToken } from "./tokens";

export type SessionUser = {
  id: string;
  fullName: string;
  displayName: string;
};

/** Creates a session row and returns the raw token (cookie only) plus its expiry. */
export async function createSessionRecord(userId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_LIFETIME_MS);

  await prisma.session.create({
    data: {
      userId,
      tokenHash: hashSessionToken(token),
      expiresAt,
    },
    select: { id: true },
  });

  return { token, expiresAt };
}

/**
 * Returns the owning user only if the session exists and has not expired.
 * Expiry is decided by the database clock (`now()`), like every other time
 * check in the app, so no clock is read while rendering.
 */
export async function findSessionUser(tokenHash: string): Promise<SessionUser | null> {
  const rows = await prisma.$queryRaw<SessionUser[]>`
    SELECT "User"."id"          AS "id",
           "User"."fullName"    AS "fullName",
           "User"."displayName" AS "displayName"
    FROM "Session"
    JOIN "User" ON "User"."id" = "Session"."userId"
    WHERE "Session"."tokenHash" = ${tokenHash}::text
      AND "Session"."expiresAt" > now()
    LIMIT 1
  `;

  return rows.length > 0 ? rows[0] : null;
}

export async function deleteSessionByTokenHash(tokenHash: string): Promise<void> {
  await prisma.session.deleteMany({ where: { tokenHash } });
}

export async function deleteExpiredSessionsForUser(userId: string): Promise<void> {
  await prisma.session.deleteMany({
    where: { userId, expiresAt: { lte: new Date() } },
  });
}

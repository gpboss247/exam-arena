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

/** Returns the owning user only if the session exists and has not expired. */
export async function findSessionUser(tokenHash: string): Promise<SessionUser | null> {
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    select: {
      expiresAt: true,
      user: { select: { id: true, fullName: true, displayName: true } },
    },
  });

  if (!session || session.expiresAt.getTime() <= Date.now()) {
    return null;
  }

  return session.user;
}

export async function deleteSessionByTokenHash(tokenHash: string): Promise<void> {
  await prisma.session.deleteMany({ where: { tokenHash } });
}

export async function deleteExpiredSessionsForUser(userId: string): Promise<void> {
  await prisma.session.deleteMany({
    where: { userId, expiresAt: { lte: new Date() } },
  });
}

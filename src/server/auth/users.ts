import { prisma } from "@/server/db";

export type AuthUserRecord = {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  displayName: string;
};

/** Emails are stored lower-cased, so normalise before every lookup or create. */
export function findUserByEmail(email: string): Promise<AuthUserRecord | null> {
  return prisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: {
      id: true,
      email: true,
      passwordHash: true,
      fullName: true,
      displayName: true,
    },
  });
}

export function createUser(input: {
  email: string;
  passwordHash: string;
  fullName: string;
  displayName: string;
}): Promise<AuthUserRecord> {
  return prisma.user.create({
    data: {
      email: input.email.trim().toLowerCase(),
      passwordHash: input.passwordHash,
      fullName: input.fullName,
      displayName: input.displayName,
    },
    select: {
      id: true,
      email: true,
      passwordHash: true,
      fullName: true,
      displayName: true,
    },
  });
}

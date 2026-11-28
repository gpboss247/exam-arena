import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import { pgAdapterOptions } from "./pg-options";

/**
 * Shared Prisma Client for the application (development database).
 *
 * Cached on globalThis so Next.js hot reload reuses one instance instead of
 * opening a new connection pool on every module reload.
 */

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createPrismaClient(): PrismaClient {
  const url = process.env.DATABASE_URL;

  if (!url || url.trim().length === 0) {
    throw new Error("DATABASE_URL is missing. Add it to .env (see .env.example).");
  }

  return new PrismaClient({ adapter: new PrismaPg(pgAdapterOptions(url)) });
}

export const prisma: PrismaClient = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

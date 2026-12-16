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

const DEFAULT_POOL_MAX = 10;
const MIN_POOL_MAX = 1;
const MAX_POOL_MAX = 10;
const CONNECTION_TIMEOUT_MS = 15000;

/**
 * Pool size for this client, from the optional DATABASE_POOL_MAX variable.
 *
 * The live app runs on serverless functions and every function instance keeps
 * its own connection pool, all connecting through the shared Supabase pooler.
 * The default of 10 connections per instance can exhaust that shared pooler
 * when several instances run at once, so a small value such as 3 can be set.
 *
 * Accepts only a whole number from 1 to 10. Anything missing, empty,
 * non-numeric, decimal or out of range falls back to 10 (the default
 * behaviour). The value is never printed.
 */
function poolMaxFromEnv(): number {
  const raw = process.env.DATABASE_POOL_MAX?.trim();

  if (raw === undefined || !/^\d+$/.test(raw)) {
    return DEFAULT_POOL_MAX;
  }

  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < MIN_POOL_MAX || parsed > MAX_POOL_MAX) {
    return DEFAULT_POOL_MAX;
  }

  return parsed;
}

function createPrismaClient(): PrismaClient {
  const url = process.env.DATABASE_URL;

  if (!url || url.trim().length === 0) {
    throw new Error("DATABASE_URL is missing. Add it to .env (see .env.example).");
  }

  return new PrismaClient({
    adapter: new PrismaPg({
      ...pgAdapterOptions(url),
      max: poolMaxFromEnv(),
      connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    }),
  });
}

export const prisma: PrismaClient = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

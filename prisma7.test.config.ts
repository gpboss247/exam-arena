import "dotenv/config";
import { defineConfig } from "prisma/config";

/**
 * Test database Prisma configuration (`exam-arena-test`).
 *
 * Used only by `npm.cmd run db:migrate:test`, which runs
 *   prisma migrate deploy --config prisma7.test.config.ts
 *
 * This file uses DATABASE_URL_TEST exclusively and never falls back to
 * DATABASE_URL. No seed command is configured: the test database is
 * migrated but not seeded.
 *
 * Error messages below name variables only; they never include a URL.
 */
const testUrl = process.env.DATABASE_URL_TEST?.trim();
const devUrl = process.env.DATABASE_URL?.trim();

if (!testUrl) {
  throw new Error(
    "DATABASE_URL_TEST is missing or empty. The test database commands need a real testing database URL.",
  );
}

if (!devUrl) {
  throw new Error(
    "DATABASE_URL is missing or empty. It is required as a guard so the test database can be verified as different from the development database.",
  );
}

if (testUrl === devUrl) {
  throw new Error(
    "DATABASE_URL_TEST must not be identical to DATABASE_URL. Refusing to run test migrations against the development database.",
  );
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: testUrl,
  },
});

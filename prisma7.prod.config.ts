import "dotenv/config";
import { defineConfig } from "prisma/config";

/**
 * Production migration Prisma configuration.
 *
 * Used only by `npm.cmd run db:migrate:prod`, which runs
 *   node scripts/check-db-env.mjs --prod
 *   prisma migrate deploy --config prisma7.prod.config.ts
 *
 * This file reads DATABASE_URL_PROD_MIGRATIONS exclusively and never falls
 * back to DATABASE_URL or DATABASE_URL_TEST. There is no sentinel URL: a
 * production migration must never run against a placeholder. No seed command
 * is configured: production is migrated but not seeded.
 *
 * Error messages below name the variable only; they never include a URL.
 */
const prodUrl = process.env.DATABASE_URL_PROD_MIGRATIONS?.trim();

if (!prodUrl) {
  throw new Error(
    "DATABASE_URL_PROD_MIGRATIONS is missing or empty. The production migration command needs a real production database URL.",
  );
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: prodUrl,
  },
});

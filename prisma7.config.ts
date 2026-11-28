import "dotenv/config";
import { defineConfig } from "prisma/config";

/**
 * Development Prisma configuration.
 *
 * Every Prisma command in this project needs `--config`, e.g.
 *   prisma generate --config prisma7.config.ts
 *   prisma migrate dev --name init --config prisma7.config.ts
 * (the npm scripts `db:generate` / `db:migrate` include it for you).
 *
 * `prisma generate` must work without a database connection, so when
 * DATABASE_URL is missing we hand the CLI a harmless local sentinel URL.
 * Migrations never use the sentinel: `npm.cmd run db:migrate` first runs
 * scripts/check-db-env.mjs, which fails unless a real DATABASE_URL is set.
 */
const GENERATE_ONLY_SENTINEL =
  "postgresql://generate_only:generate_only@localhost:5432/generate_only?schema=public";

const databaseUrl = process.env.DATABASE_URL?.trim();

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: databaseUrl && databaseUrl.length > 0 ? databaseUrl : GENERATE_ONLY_SENTINEL,
  },
});

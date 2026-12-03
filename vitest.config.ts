import { defineConfig } from "vitest/config";

/**
 * Vitest configuration for the permanent suite.
 *
 * Option names and semantics were verified against the installed
 * `vitest@5.1.2` type definitions (`dist/chunks/plugin.d*.d.ts`):
 * `environment`, `include`, `setupFiles`, `isolate`, `fileParallelism`,
 * `testTimeout`, `hookTimeout`, plus `pool` (default `'forks'`).
 *
 * - `isolate: true` gives each test file its own module graph, so
 *   `src/server/db.ts` is evaluated afresh per file and every file gets its own
 *   Prisma client and connection pool.
 * - `fileParallelism: false` runs files one at a time because they share a
 *   single TEST database.
 * - The default `forks` pool is kept. `tests/setup.ts` is the only place that
 *   selects the database, and it is idempotent per process, so behaviour is the
 *   same whether files share a worker or get separate child processes.
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    setupFiles: ["./tests/setup.ts"],
    isolate: true,
    fileParallelism: false,
    testTimeout: 60000,
    hookTimeout: 60000,
  },
});

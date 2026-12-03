import "dotenv/config";
import { resolveTestDatabaseUrl } from "./env-guard";

/**
 * The only place that selects the database for the test suite.
 *
 * Runs before any test file imports `src/server/db.ts`, so the Prisma client
 * built during the test run is always connected to the TEST database.
 *
 * `setupFiles` execute once per test file, so this must stay idempotent within
 * a worker process: after the first successful replacement, `DATABASE_URL`
 * already equals `DATABASE_URL_TEST` and must not be compared again.
 *
 * The marker is a process-scoped `Symbol.for` key holding only an
 * initialisation status. It never holds a URL or any database identity, and it
 * cannot be forged through an environment variable because no environment
 * variable is read to decide it.
 */

type SetupMarker = { readonly initialised: true };

const SETUP_KEY = Symbol.for("exam-arena.tests.setup");

function readMarker(): SetupMarker | undefined {
  const value: unknown = Reflect.get(process, SETUP_KEY);

  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  if (!("initialised" in value) || value.initialised !== true) {
    return undefined;
  }

  return { initialised: true };
}

if (readMarker() === undefined) {
  const testUrl = resolveTestDatabaseUrl({
    DATABASE_URL: process.env.DATABASE_URL,
    DATABASE_URL_TEST: process.env.DATABASE_URL_TEST,
  });

  // Replace the URL before setting the marker: the Prisma client is created
  // from `DATABASE_URL` on first import of `src/server/db.ts`.
  process.env.DATABASE_URL = testUrl;

  const marker: SetupMarker = { initialised: true };
  Reflect.set(process, SETUP_KEY, marker);
}

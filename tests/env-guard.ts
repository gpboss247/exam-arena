/**
 * Database guard for the test suite (pure module).
 *
 * This module must not import Prisma, `src/server/db.ts` or anything that reads
 * a connection string. `tests/setup.ts` imports it before the guard and the
 * `DATABASE_URL` replacement complete.
 *
 * The guard answers one question: do `DATABASE_URL_TEST` and `DATABASE_URL`
 * point at the same underlying database? Supabase URLs are treated specially,
 * because two projects can share a pooler hostname, and one project can be
 * reached through several hosts, ports and usernames.
 *
 * Nothing here prints or returns a URL, host, database name, username,
 * password or project reference. Error messages name variables or conditions.
 */

type SupabaseEndpointKind = "direct" | "shared-pooler";

type DatabaseIdentity =
  | { readonly kind: "supabase"; readonly endpoint: SupabaseEndpointKind; readonly projectRef: string }
  | { readonly kind: "postgres"; readonly host: string; readonly database: string }
  | { readonly kind: "unsupported-supabase" };

/** `db.<PROJECT_REF>.supabase.co`: both the direct endpoint and the dedicated pooler. */
const DIRECT_HOST = /^db\.([a-z0-9]+)\.supabase\.co$/;

/** Shared pooler: `<REGION>.pooler.supabase.com`, with the project in the username. */
const POOLER_SUFFIX = ".pooler.supabase.com";

/** Any other host under these suffixes is a Supabase endpoint we cannot classify. */
const SUPABASE_SUFFIXES = [".supabase.co", ".supabase.com"];

/** PostgreSQL URL schemes accepted by the project's Prisma driver adapter. */
const SUPPORTED_PROTOCOLS = new Set(["postgres:", "postgresql:"]);

const MISSING_TEST = "DATABASE_URL_TEST is missing or empty.";
const MISSING_DEV = "DATABASE_URL is missing or empty.";
const IDENTICAL = "DATABASE_URL_TEST must not be identical to DATABASE_URL.";
const SAME_DATABASE = "DATABASE_URL_TEST and DATABASE_URL identify the same database.";
const UNCLASSIFIABLE = "A database connection URL could not be classified safely.";
const MIXED = "One connection URL is a Supabase endpoint and the other is not; refusing to assume they are different databases.";
const UNSUPPORTED_SCHEME = "A database connection URL does not use a supported PostgreSQL scheme.";
const MALFORMED = "A database connection URL is not a parseable URL.";

function normaliseHost(hostname: string): string {
  const lower = hostname.toLowerCase();
  return lower.endsWith(".") ? lower.slice(0, -1) : lower;
}

function parseConnectionUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(MALFORMED);
  }

  if (!SUPPORTED_PROTOCOLS.has(url.protocol)) {
    throw new Error(UNSUPPORTED_SCHEME);
  }

  return url;
}

/**
 * Project reference from a shared-pooler username of the form
 * `<ROLE>.<PROJECT_REF>`. The reference is the final dot-separated segment.
 * Returns null when the username does not carry a usable reference.
 */
function projectRefFromUsername(rawUsername: string): string | null {
  let username: string;
  try {
    username = decodeURIComponent(rawUsername);
  } catch {
    return null;
  }

  const segments = username.split(".");
  const role = segments[0];
  const projectRef = segments[segments.length - 1];

  if (segments.length < 2 || role.length === 0 || projectRef.length === 0) {
    return null;
  }

  return projectRef;
}

function identify(raw: string): DatabaseIdentity {
  const url = parseConnectionUrl(raw);
  const host = normaliseHost(url.hostname);

  if (host.endsWith(POOLER_SUFFIX)) {
    const label = host.slice(0, -POOLER_SUFFIX.length);
    if (label.length === 0) {
      return { kind: "unsupported-supabase" };
    }

    // The project reference comes from the username, never from the pooler host.
    const projectRef = projectRefFromUsername(url.username);
    if (projectRef === null) {
      return { kind: "unsupported-supabase" };
    }

    return { kind: "supabase", endpoint: "shared-pooler", projectRef };
  }

  const direct = DIRECT_HOST.exec(host);
  if (direct !== null && direct[1].length > 0) {
    return { kind: "supabase", endpoint: "direct", projectRef: direct[1] };
  }

  if (SUPABASE_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
    return { kind: "unsupported-supabase" };
  }

  const database = url.pathname.startsWith("/") ? url.pathname.slice(1) : url.pathname;
  if (database.length === 0) {
    throw new Error(UNCLASSIFIABLE);
  }

  return { kind: "postgres", host, database };
}

/**
 * Return the test URL when it demonstrably points at a different database.
 * Throws a sanitised error when that cannot be established safely.
 *
 * Ports and usernames never establish that two endpoints are different
 * databases. For non-Supabase PostgreSQL the conservative rule is a matching
 * normalised hostname plus a matching database name.
 */
export function resolveTestDatabaseUrl(env: {
  DATABASE_URL?: string;
  DATABASE_URL_TEST?: string;
}): string {
  const testUrl = env.DATABASE_URL_TEST?.trim() ?? "";
  const devUrl = env.DATABASE_URL?.trim() ?? "";

  if (testUrl.length === 0) {
    throw new Error(MISSING_TEST);
  }
  if (devUrl.length === 0) {
    throw new Error(MISSING_DEV);
  }
  if (testUrl === devUrl) {
    throw new Error(IDENTICAL);
  }

  const testIdentity = identify(testUrl);
  const devIdentity = identify(devUrl);

  if (testIdentity.kind === "unsupported-supabase" || devIdentity.kind === "unsupported-supabase") {
    throw new Error(UNCLASSIFIABLE);
  }

  if (testIdentity.kind === "supabase" && devIdentity.kind === "supabase") {
    if (testIdentity.projectRef === devIdentity.projectRef) {
      throw new Error(SAME_DATABASE);
    }
    return testUrl;
  }

  if (testIdentity.kind === "supabase" || devIdentity.kind === "supabase") {
    throw new Error(MIXED);
  }

  if (testIdentity.host === devIdentity.host && testIdentity.database === devIdentity.database) {
    throw new Error(SAME_DATABASE);
  }

  return testUrl;
}

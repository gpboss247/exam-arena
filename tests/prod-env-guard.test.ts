import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { describe, expect, test } from "vitest";

/**
 * Production migration environment guard (`scripts/check-db-env.mjs --prod`).
 *
 * Every connection string below is synthetic: the password is a dummy value
 * and no test here reads `.env` or opens a database connection. The script
 * only reads environment variables and exits.
 *
 * The child process is given a deterministic environment: the three database
 * variables are removed and DOTENV_CONFIG_PATH points at a file that does not
 * exist, so the real `.env` can neither mask nor inject a value. Assertions
 * never print a connection string; the sanitisation test reports only labels.
 */

const GUARD_SCRIPT = fileURLToPath(new URL("../scripts/check-db-env.mjs", import.meta.url));

const HOST = "aws-1-eu-west-1.pooler.supabase.com";
const USER = "prisma.ndqtpsbzrztudfxcpypy";
const PASSWORD = "dummy-pw";
const SSLCERT = "C:/Tools/supabase-root.crt";

const VALID_QUERY = `sslmode=require&sslaccept=strict&sslcert=${SSLCERT}`;

function buildUrl(options: {
  readonly scheme?: string;
  readonly user?: string;
  readonly password?: string | null;
  readonly host?: string;
  readonly port?: string | null;
  readonly database?: string;
  readonly query?: string;
}): string {
  const scheme = options.scheme ?? "postgresql";
  const user = options.user ?? USER;
  const password = options.password === undefined ? PASSWORD : options.password;
  const host = options.host ?? HOST;
  const port = options.port === undefined ? "5432" : options.port;
  const database = options.database ?? "postgres";
  const query = options.query ?? VALID_QUERY;

  const credentials = password === null ? user : `${user}:${password}`;
  const portPart = port === null ? "" : `:${port}`;

  return `${scheme}://${credentials}@${host}${portPart}/${database}?${query}`;
}

const VALID_URL = buildUrl({});

type GuardEnv = {
  readonly prod?: string;
  readonly dev?: string;
  readonly test?: string;
};

type GuardResult = { readonly status: number | null; readonly output: string };

function runGuard(env: GuardEnv): GuardResult {
  const childEnv: NodeJS.ProcessEnv = { ...process.env };
  delete childEnv.DATABASE_URL;
  delete childEnv.DATABASE_URL_TEST;
  delete childEnv.DATABASE_URL_PROD_MIGRATIONS;
  childEnv.DOTENV_CONFIG_PATH = "definitely-not-a-real-dotenv-file.env";

  if (env.prod !== undefined) childEnv.DATABASE_URL_PROD_MIGRATIONS = env.prod;
  if (env.dev !== undefined) childEnv.DATABASE_URL = env.dev;
  if (env.test !== undefined) childEnv.DATABASE_URL_TEST = env.test;

  const result = spawnSync(process.execPath, [GUARD_SCRIPT, "--prod"], {
    env: childEnv,
    encoding: "utf8",
    windowsHide: true,
  });

  return {
    status: result.status,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`,
  };
}

function expectFailure(env: GuardEnv, expectedFragment: string): void {
  const { status, output } = runGuard(env);
  expect(status).toBe(1);
  expect(output).toContain("Database environment check failed for the production migration database.");
  expect(output).toContain(expectedFragment);
}

describe("check-db-env --prod: required variable", () => {
  test("a missing variable fails with MISSING", () => {
    expectFailure({}, "DATABASE_URL_PROD_MIGRATIONS: MISSING");
  });

  test("a whitespace-only variable fails with MISSING", () => {
    expectFailure({ prod: "   " }, "DATABASE_URL_PROD_MIGRATIONS: MISSING");
  });
});

describe("check-db-env --prod: valid production URL", () => {
  test("the confirmed endpoint and TLS parameters pass", () => {
    const { status, output } = runGuard({ prod: VALID_URL });

    expect(status).toBe(0);
    expect(output).toContain("DATABASE_URL_PROD_MIGRATIONS: defined");
    expect(output).toContain("Production migration environment OK.");
  });

  test("an uppercase host and a trailing DNS dot are accepted", () => {
    const uppercase = runGuard({ prod: buildUrl({ host: HOST.toUpperCase() }) });
    const trailingDot = runGuard({ prod: buildUrl({ host: `${HOST}.` }) });

    expect(uppercase.status).toBe(0);
    expect(trailingDot.status).toBe(0);
  });
});

describe("check-db-env --prod: endpoint identity", () => {
  test("a wrong host is rejected", () => {
    expectFailure(
      { prod: buildUrl({ host: "aws-0-eu-central-1.pooler.supabase.com" }) },
      "does not point at the production pooler host",
    );
    expectFailure(
      { prod: buildUrl({ host: "db.ndqtpsbzrztudfxcpypy.supabase.co" }) },
      "does not point at the production pooler host",
    );
    expectFailure({ prod: buildUrl({ host: "localhost" }) }, "does not point at the production pooler host");
  });

  test("a wrong port is rejected", () => {
    expectFailure({ prod: buildUrl({ port: "6543" }) }, "must use port 5432");
    expectFailure({ prod: buildUrl({ port: "5433" }) }, "must use port 5432");
    expectFailure({ prod: buildUrl({ port: null }) }, "must use port 5432");
  });

  test("a wrong database is rejected", () => {
    expectFailure({ prod: buildUrl({ database: "exam" }) }, "must target the production database");
    expectFailure({ prod: buildUrl({ database: "postgres/extra" }) }, "must target the production database");
  });

  test("a wrong role is rejected", () => {
    expectFailure(
      { prod: buildUrl({ user: "postgres.ndqtpsbzrztudfxcpypy" }) },
      "must use the production migration role",
    );
    expectFailure({ prod: buildUrl({ user: "prisma.otheraaaa" }) }, "must use the production migration role");
    expectFailure({ prod: buildUrl({ user: "prisma" }) }, "must use the production migration role");
    expectFailure(
      { prod: buildUrl({ user: "prisma.ndqtpsbzrztudfxcpypy.extra" }) },
      "must use the production migration role",
    );
  });

  test("a missing or empty password is rejected", () => {
    expectFailure({ prod: buildUrl({ password: null }) }, "password is missing or empty");
    expectFailure({ prod: buildUrl({ password: "" }) }, "password is missing or empty");
  });
});

describe("check-db-env --prod: TLS parameters", () => {
  test("sslmode must be require and present exactly once", () => {
    expectFailure(
      { prod: buildUrl({ query: `sslaccept=strict&sslcert=${SSLCERT}` }) },
      "is missing sslmode",
    );
    expectFailure(
      { prod: buildUrl({ query: `sslmode=prefer&sslaccept=strict&sslcert=${SSLCERT}` }) },
      "invalid sslmode",
    );
    expectFailure(
      { prod: buildUrl({ query: `sslmode=disable&sslaccept=strict&sslcert=${SSLCERT}` }) },
      "invalid sslmode",
    );
    expectFailure(
      { prod: buildUrl({ query: `sslmode=verify-full&sslaccept=strict&sslcert=${SSLCERT}` }) },
      "invalid sslmode",
    );
  });

  test("sslaccept must be strict and present exactly once", () => {
    expectFailure(
      { prod: buildUrl({ query: `sslmode=require&sslcert=${SSLCERT}` }) },
      "is missing sslaccept",
    );
    expectFailure(
      { prod: buildUrl({ query: `sslmode=require&sslaccept=accept_invalid_certs&sslcert=${SSLCERT}` }) },
      "invalid sslaccept",
    );
  });

  test("sslcert must be the absolute certificate path and present exactly once", () => {
    expectFailure({ prod: buildUrl({ query: "sslmode=require&sslaccept=strict" }) }, "is missing sslcert");
    expectFailure(
      { prod: buildUrl({ query: "sslmode=require&sslaccept=strict&sslcert=" }) },
      "invalid sslcert",
    );
    expectFailure(
      { prod: buildUrl({ query: "sslmode=require&sslaccept=strict&sslcert=./ca.crt" }) },
      "invalid sslcert",
    );
    expectFailure(
      { prod: buildUrl({ query: "sslmode=require&sslaccept=strict&sslcert=C:/Other/ca.crt" }) },
      "invalid sslcert",
    );
  });

  test("sslrootcert is rejected", () => {
    expectFailure(
      { prod: buildUrl({ query: `sslmode=require&sslaccept=strict&sslrootcert=${SSLCERT}` }) },
      "must not use sslrootcert",
    );
    expectFailure(
      { prod: buildUrl({ query: `${VALID_QUERY}&sslrootcert=${SSLCERT}` }) },
      "must not use sslrootcert",
    );
  });

  test("duplicate sslmode, sslaccept and sslcert parameters are rejected", () => {
    expectFailure(
      { prod: buildUrl({ query: `sslmode=require&sslmode=require&sslaccept=strict&sslcert=${SSLCERT}` }) },
      "more than one sslmode",
    );
    expectFailure(
      { prod: buildUrl({ query: `sslmode=require&sslaccept=strict&sslaccept=strict&sslcert=${SSLCERT}` }) },
      "more than one sslaccept",
    );
    expectFailure(
      { prod: buildUrl({ query: `sslmode=require&sslaccept=strict&sslcert=${SSLCERT}&sslcert=${SSLCERT}` }) },
      "more than one sslcert",
    );
  });
});

describe("check-db-env --prod: scheme and format", () => {
  test("a non-PostgreSQL scheme is rejected", () => {
    expectFailure({ prod: buildUrl({ scheme: "mysql" }) }, "does not use a PostgreSQL scheme");
  });

  test("an unparseable URL is rejected", () => {
    expectFailure({ prod: "not a url" }, "is not a parseable URL");
  });
});

describe("check-db-env --prod: separation from development and test", () => {
  test("a production URL identical to DATABASE_URL is rejected", () => {
    expectFailure({ prod: VALID_URL, dev: VALID_URL }, "is identical to DATABASE_URL");
  });

  test("a production URL identical to DATABASE_URL_TEST is rejected", () => {
    expectFailure({ prod: VALID_URL, test: VALID_URL }, "is identical to DATABASE_URL_TEST");
  });

  test("a production URL with a different password than DATABASE_URL still passes", () => {
    const { status } = runGuard({
      prod: VALID_URL,
      dev: buildUrl({ password: "another-dummy-pw" }),
    });

    expect(status).toBe(0);
  });
});

describe("check-db-env --prod: sanitised output", () => {
  test("no output exposes the password, host, role, certificate path or complete URL", () => {
    const cases: readonly { readonly label: string; readonly env: GuardEnv }[] = [
      { label: "valid", env: { prod: VALID_URL } },
      { label: "wrong host", env: { prod: buildUrl({ host: "localhost" }) } },
      { label: "wrong port", env: { prod: buildUrl({ port: "6543" }) } },
      { label: "wrong database", env: { prod: buildUrl({ database: "exam" }) } },
      { label: "wrong role", env: { prod: buildUrl({ user: "postgres.ndqtpsbzrztudfxcpypy" }) } },
      { label: "empty password", env: { prod: buildUrl({ password: "" }) } },
      {
        label: "wrong sslmode",
        env: { prod: buildUrl({ query: `sslmode=prefer&sslaccept=strict&sslcert=${SSLCERT}` }) },
      },
      { label: "sslrootcert", env: { prod: buildUrl({ query: `${VALID_QUERY}&sslrootcert=${SSLCERT}` }) } },
      {
        label: "duplicate sslmode",
        env: {
          prod: buildUrl({ query: `sslmode=require&sslmode=require&sslaccept=strict&sslcert=${SSLCERT}` }),
        },
      },
      { label: "identical to dev", env: { prod: VALID_URL, dev: VALID_URL } },
    ];

    const sensitive = [PASSWORD, "another-dummy-pw", HOST, USER, SSLCERT, VALID_URL, "supabase.com"];

    const leaked = cases
      .filter(({ env }) => {
        const { output } = runGuard(env);
        return sensitive.some((candidate) => output.includes(candidate));
      })
      .map(({ label }) => label);

    expect(leaked).toEqual([]);
  });
});

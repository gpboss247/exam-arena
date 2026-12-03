import { describe, expect, test } from "vitest";

import { resolveTestDatabaseUrl } from "./env-guard";

/**
 * Synthetic connection strings only. No value here comes from `.env`.
 *
 * Assertions never print a connection string: `captureError` returns the
 * message, and the sanitisation test only reports a case label.
 */

const DIRECT_A = "postgresql://postgres:secret@db.aaaa.supabase.co:5432/postgres";
const DIRECT_B = "postgresql://postgres:secret@db.bbbb.supabase.co:5432/postgres";
const DIRECT_A_OTHER_PORT = "postgresql://postgres:secret@db.aaaa.supabase.co:6543/postgres";

const POOLER_HOST = "aws-0-eu-central-1.pooler.supabase.com";
const POOLER_A = `postgresql://postgres.aaaa:secret@${POOLER_HOST}:5432/postgres`;
const POOLER_B = `postgresql://postgres.bbbb:secret@${POOLER_HOST}:5432/postgres`;
const POOLER_A_OTHER_ROLE = `postgresql://readonly.aaaa:secret@${POOLER_HOST}:6543/postgres`;
const POOLER_NO_REF = `postgresql://postgres:secret@${POOLER_HOST}:5432/postgres`;
const POOLER_EMPTY_REF = `postgresql://postgres.:secret@${POOLER_HOST}:5432/postgres`;
const POOLER_EMPTY_ROLE = `postgresql://.aaaa:secret@${POOLER_HOST}:5432/postgres`;

const UNRECOGNISED_SUPABASE =
  "postgresql://postgres:secret@db.eu-west-1.aws.abc.supabase.co:5432/postgres";

const PLAIN_A = "postgresql://alice:pw-one@db.example.com:5432/exam";
const PLAIN_A_OTHER_CREDENTIALS = "postgresql://bob:pw-two@db.example.com:5433/exam";
const PLAIN_A_OTHER_DATABASE = "postgresql://alice:pw-one@db.example.com:5432/exam_test";
const PLAIN_B = "postgresql://alice:pw-one@db2.example.com:5432/exam";

const SAME_DATABASE = "DATABASE_URL_TEST and DATABASE_URL identify the same database.";
const UNCLASSIFIABLE = "A database connection URL could not be classified safely.";

function captureError(env: { DATABASE_URL?: string; DATABASE_URL_TEST?: string }): string {
  try {
    resolveTestDatabaseUrl(env);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error("Expected resolveTestDatabaseUrl to throw, but it returned.");
}

describe("resolveTestDatabaseUrl: required variables", () => {
  test("a missing test URL throws", () => {
    expect(captureError({ DATABASE_URL: DIRECT_A })).toBe("DATABASE_URL_TEST is missing or empty.");
  });

  test("a missing development URL throws", () => {
    expect(captureError({ DATABASE_URL_TEST: DIRECT_B })).toBe("DATABASE_URL is missing or empty.");
  });

  test("empty and whitespace-only URLs throw", () => {
    expect(captureError({ DATABASE_URL: DIRECT_A, DATABASE_URL_TEST: "   " })).toBe(
      "DATABASE_URL_TEST is missing or empty.",
    );
    expect(captureError({ DATABASE_URL: " ", DATABASE_URL_TEST: DIRECT_B })).toBe(
      "DATABASE_URL is missing or empty.",
    );
  });

  test("identical URL strings throw", () => {
    expect(captureError({ DATABASE_URL: DIRECT_A, DATABASE_URL_TEST: DIRECT_A })).toBe(
      "DATABASE_URL_TEST must not be identical to DATABASE_URL.",
    );
  });
});


describe("resolveTestDatabaseUrl: Supabase identity", () => {
  test("the same project reached directly and through the shared pooler is rejected", () => {
    expect(captureError({ DATABASE_URL: DIRECT_A, DATABASE_URL_TEST: POOLER_A })).toBe(SAME_DATABASE);
  });

  test("the same project on the shared pooler and the direct host, reversed, is rejected", () => {
    expect(captureError({ DATABASE_URL: POOLER_A, DATABASE_URL_TEST: DIRECT_A })).toBe(SAME_DATABASE);
  });

  test("the same project on two ports (direct and dedicated pooler) is rejected", () => {
    expect(
      captureError({ DATABASE_URL: DIRECT_A, DATABASE_URL_TEST: DIRECT_A_OTHER_PORT }),
    ).toBe(SAME_DATABASE);
  });

  test("different project references on the same pooler host are allowed", () => {
    const url = resolveTestDatabaseUrl({ DATABASE_URL: POOLER_A, DATABASE_URL_TEST: POOLER_B });
    expect(url === POOLER_B).toBe(true);
  });

  test("the same pooler project with a different role and port is rejected", () => {
    expect(
      captureError({ DATABASE_URL: POOLER_A, DATABASE_URL_TEST: POOLER_A_OTHER_ROLE }),
    ).toBe(SAME_DATABASE);
  });

  test("different direct projects are allowed", () => {
    const url = resolveTestDatabaseUrl({ DATABASE_URL: DIRECT_A, DATABASE_URL_TEST: DIRECT_B });
    expect(url === DIRECT_B).toBe(true);
  });

  test("an unrecognised Supabase endpoint fails closed", () => {
    expect(
      captureError({ DATABASE_URL: UNRECOGNISED_SUPABASE, DATABASE_URL_TEST: DIRECT_B }),
    ).toBe(UNCLASSIFIABLE);
  });

  test("a shared-pooler username without a project reference fails closed", () => {
    expect(captureError({ DATABASE_URL: POOLER_NO_REF, DATABASE_URL_TEST: DIRECT_B })).toBe(
      UNCLASSIFIABLE,
    );
  });

  test("a shared-pooler username with an empty project reference fails closed", () => {
    expect(captureError({ DATABASE_URL: POOLER_EMPTY_REF, DATABASE_URL_TEST: DIRECT_B })).toBe(
      UNCLASSIFIABLE,
    );
  });

  test("a shared-pooler username with an empty role fails closed", () => {
    expect(captureError({ DATABASE_URL: POOLER_EMPTY_ROLE, DATABASE_URL_TEST: DIRECT_B })).toBe(
      UNCLASSIFIABLE,
    );
  });

  test("a Supabase endpoint paired with a non-Supabase endpoint fails closed", () => {
    expect(captureError({ DATABASE_URL: DIRECT_A, DATABASE_URL_TEST: PLAIN_A })).toBe(
      "One connection URL is a Supabase endpoint and the other is not; refusing to assume they are different databases.",
    );
  });
});
describe("resolveTestDatabaseUrl: ordinary PostgreSQL identity", () => {
  test("the same host and database with different credentials and port is rejected", () => {
    expect(
      captureError({ DATABASE_URL: PLAIN_A, DATABASE_URL_TEST: PLAIN_A_OTHER_CREDENTIALS }),
    ).toBe(SAME_DATABASE);
  });

  test("a trailing DNS dot does not create a different identity", () => {
    expect(
      captureError({
        DATABASE_URL: PLAIN_A,
        DATABASE_URL_TEST: "postgresql://bob:pw-two@db.example.com.:5432/exam",
      }),
    ).toBe(SAME_DATABASE);
  });

  test("hostname case does not create a different identity", () => {
    expect(
      captureError({
        DATABASE_URL: PLAIN_A,
        DATABASE_URL_TEST: "postgresql://alice:pw-one@DB.EXAMPLE.COM:5432/exam",
      }),
    ).toBe(SAME_DATABASE);
  });

  test("a different database name on the same host is allowed", () => {
    const url = resolveTestDatabaseUrl({
      DATABASE_URL: PLAIN_A,
      DATABASE_URL_TEST: PLAIN_A_OTHER_DATABASE,
    });
    expect(url === PLAIN_A_OTHER_DATABASE).toBe(true);
  });

  test("database names are compared case-sensitively", () => {
    const upperCaseDatabase = "postgresql://alice:pw-one@db.example.com:5432/EXAM";
    const url = resolveTestDatabaseUrl({ DATABASE_URL: PLAIN_A, DATABASE_URL_TEST: upperCaseDatabase });
    expect(url === upperCaseDatabase).toBe(true);
  });

  test("a different host is allowed", () => {
    const url = resolveTestDatabaseUrl({ DATABASE_URL: PLAIN_A, DATABASE_URL_TEST: PLAIN_B });
    expect(url === PLAIN_B).toBe(true);
  });

  test("a URL without a database name fails closed", () => {
    expect(
      captureError({
        DATABASE_URL: PLAIN_A,
        DATABASE_URL_TEST: "postgresql://alice:pw@db2.example.com:5432",
      }),
    ).toBe(UNCLASSIFIABLE);
  });
});

describe("resolveTestDatabaseUrl: malformed and unsupported input", () => {
  test("an unsupported scheme throws", () => {
    expect(
      captureError({ DATABASE_URL: PLAIN_A, DATABASE_URL_TEST: "mysql://alice:pw@db2.example.com:3306/exam" }),
    ).toBe("A database connection URL does not use a supported PostgreSQL scheme.");
  });

  test("an unparseable URL throws", () => {
    expect(captureError({ DATABASE_URL: PLAIN_A, DATABASE_URL_TEST: "not a url" })).toBe(
      "A database connection URL is not a parseable URL.",
    );
  });
});

describe("resolveTestDatabaseUrl: sanitised messages", () => {
  const throwingCases: {
    readonly label: string;
    readonly env: { DATABASE_URL?: string; DATABASE_URL_TEST?: string };
  }[] = [
    { label: "identical", env: { DATABASE_URL: DIRECT_A, DATABASE_URL_TEST: DIRECT_A } },
    { label: "same supabase project", env: { DATABASE_URL: DIRECT_A, DATABASE_URL_TEST: POOLER_A } },
    { label: "same pooler project", env: { DATABASE_URL: POOLER_A, DATABASE_URL_TEST: POOLER_A_OTHER_ROLE } },
    { label: "unrecognised supabase", env: { DATABASE_URL: UNRECOGNISED_SUPABASE, DATABASE_URL_TEST: DIRECT_B } },
    { label: "missing pooler reference", env: { DATABASE_URL: POOLER_NO_REF, DATABASE_URL_TEST: DIRECT_B } },
    { label: "mixed supabase and plain", env: { DATABASE_URL: DIRECT_A, DATABASE_URL_TEST: PLAIN_A } },
    { label: "same plain database", env: { DATABASE_URL: PLAIN_A, DATABASE_URL_TEST: PLAIN_A_OTHER_CREDENTIALS } },
  ];

  test("no message exposes a complete URL, a password or connection credentials", () => {
    const secrets = [
      "secret",
      "pw-one",
      "pw-two",
      "alice",
      "bob",
      "db.example.com",
      "pooler.supabase.com",
      "supabase.co",
    ];

    const leaked = throwingCases
      .filter(({ env }) => {
        const message = captureError(env);
        const candidates = [
          env.DATABASE_URL ?? "",
          env.DATABASE_URL_TEST ?? "",
          ...secrets,
        ];
        return candidates.some((candidate) => candidate.length > 0 && message.includes(candidate));
      })
      .map(({ label }) => label);

    expect(leaked).toEqual([]);
  });
});



import { prisma } from "./db";

/**
 * Public share-result data (server only). Plain module: no Next.js imports and
 * no `use server` directive.
 *
 * This module never reads a session, a cookie or a header. The share token is
 * the only identifier it accepts, and the returned object carries exactly the
 * five fields the public share card renders: display name, quiz title, score,
 * question count and completion date. No id, email, password hash, token,
 * answer, pass mark or pass/fail outcome can reach a component, a prop or the
 * rendered HTML.
 *
 * `total` is the attempt's recorded question-count snapshot. It is null for a
 * legacy attempt whose denominator was never recorded, and the page renders
 * that truthfully rather than inventing a denominator.
 *
 * This page makes no time decision, so no clock is read here.
 */

export type SharedResult = {
  readonly displayName: string;
  readonly quizTitle: string;
  readonly score: number;
  readonly total: number | null;
  readonly completedAt: Date;
};

/** The schema allows a null score, so the row type says so and is narrowed. */
type SharedResultRow = {
  displayName: string;
  quizTitle: string;
  score: number | null;
  total: number | null;
  completedAt: Date;
};

/** At least 16, at most 64 URL-safe characters. Generated tokens are 22. */
const SHARE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;

/** Sanitised: no id, token or score ever appears in the message. */
const SHARED_RESULT_UNREADABLE_MESSAGE = "This shared result could not be loaded.";

/**
 * Pure format check. True only for `^[A-Za-z0-9_-]{16,64}$`: the base64url
 * alphabet, no padding, no whitespace, no `.` and no `/`.
 */
export function isValidShareToken(value: string): boolean {
  return SHARE_TOKEN_PATTERN.test(value);
}

/**
 * The public result behind a share token, or null.
 *
 * A token that fails the format check returns null before the database is
 * touched, so a malformed token can never cause a query.
 *
 * One `$queryRaw`, token bound as a parameter, quoted identifiers, explicit
 * column list: display name (never the full name or the email), the quiz title,
 * the attempt score, the attempt's recorded question-count snapshot and the
 * submission time. `submittedAt IS NOT NULL` means an in-progress attempt can
 * never be shared.
 */
export async function getSharedResult(token: string): Promise<SharedResult | null> {
  if (!isValidShareToken(token)) {
    return null;
  }

  const rows = await prisma.$queryRaw<SharedResultRow[]>`
    SELECT "User"."displayName"       AS "displayName",
           "Quiz"."title"             AS "quizTitle",
           "Attempt"."score"          AS "score",
           "Attempt"."totalQuestions" AS "total",
           "Attempt"."submittedAt"    AS "completedAt"
    FROM "Attempt"
    JOIN "User" ON "User"."id" = "Attempt"."userId"
    JOIN "Quiz" ON "Quiz"."id" = "Attempt"."quizId"
    WHERE "Attempt"."shareToken" = ${token}::text
      AND "Attempt"."submittedAt" IS NOT NULL
    LIMIT 1
  `;

  if (rows.length === 0) {
    return null;
  }

  const row = rows[0];

  // A submitted attempt has a non-negative score, and inside 0..total when the
  // recorded denominator exists. Anything else is an inconsistent stored row:
  // report it without leaking the value.
  if (row.score === null || !Number.isSafeInteger(row.score) || row.score < 0) {
    throw new Error(SHARED_RESULT_UNREADABLE_MESSAGE);
  }
  if (row.total !== null) {
    if (!Number.isSafeInteger(row.total) || row.total < 0 || row.score > row.total) {
      throw new Error(SHARED_RESULT_UNREADABLE_MESSAGE);
    }
  }

  return {
    displayName: row.displayName,
    quizTitle: row.quizTitle,
    score: row.score,
    total: row.total,
    completedAt: row.completedAt,
  };
}

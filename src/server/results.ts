import { prisma } from "./db";

/**
 * Result data for the result page and My Results (server only). Plain module:
 * no Next.js imports and no `use server` directive.
 *
 * Closure (`isClosed`) and submission decisions come from the database clock,
 * never from `new Date()`. Explicit column lists only: nothing here selects
 * `isCorrect`, an answer key, any answer-key text or a per-question result, so no
 * correctness data can reach a component, a prop or the rendered HTML.
 *
 * The denominator and the pass mark come from the attempt's recorded snapshots
 * (`Attempt.totalQuestions`, `Attempt.passPercentage`), never from the quiz's
 * current content. Both are NULL for a legacy attempt, which must be rendered
 * truthfully without a fabricated denominator.
 *
 * `getAttemptResult` returns stored facts only. Percentage, unanswered count and
 * pass/fail are derived by the pure `evaluateResult` helper, so no derived key
 * that could resemble correctness data is added to the returned object.
 */

/** The distinct result states. They must never be collapsed into one another. */
export type PassFailState = "not_recorded" | "not_set" | "not_applicable" | "passed" | "failed";

export type ResultEvaluation = {
  /** Floored whole percentage, or null when it cannot be calculated. */
  readonly percentage: number | null;
  /** Answered but wrong. Derivable even without a recorded denominator. */
  readonly incorrectCount: number;
  /** Requires a recorded question-count denominator. */
  readonly unansweredCount: number | null;
  readonly passFail: PassFailState;
};

export type AttemptResult = {
  readonly attemptId: string;
  readonly slug: string;
  readonly title: string;
  readonly score: number;
  /** Attempt.totalQuestions snapshot; null for a legacy attempt. */
  readonly total: number | null;
  /** Attempt.passPercentage snapshot; null when no pass mark was recorded. */
  readonly passPercentage: number | null;
  readonly answeredCount: number;
  readonly shareToken: string;
  readonly durationSeconds: number;
  readonly submittedAt: Date;
  readonly isClosed: boolean;
};

export type ResultListItem = {
  readonly slug: string;
  readonly title: string;
  readonly score: number;
  readonly total: number | null;
  readonly submittedAt: Date;
};

/** The schema allows a null score and share token, so rows are narrowed, never cast. */
type AttemptResultRow = {
  attemptId: string;
  slug: string;
  title: string;
  score: number | null;
  total: number | null;
  passPercentage: number | null;
  answeredCount: number;
  shareToken: string | null;
  durationSeconds: number;
  submittedAt: Date;
  isClosed: boolean;
};

type ResultListRow = {
  slug: string;
  title: string;
  score: number | null;
  total: number | null;
  submittedAt: Date;
};

/** Sanitised: no id, score or token ever appears in the message. */
const RESULT_UNREADABLE_MESSAGE = "This attempt's stored result could not be loaded.";

/**
 * The result summary derived from stored facts. Pure function: no database, no
 * clock, no floating point in any comparison.
 *
 * Precedence is fixed and the states never collapse:
 * 1. `totalQuestions === null` -> `not_recorded` (no percentage, no unanswered
 *    count, no pass/fail; the incorrect count is still derivable).
 * 2. `totalQuestions === 0` -> `not_applicable` (no percentage, no pass/fail).
 * 3. `totalQuestions > 0` and `passPercentage === null` -> `not_set` (score,
 *    percentage and counts shown; no pass/fail).
 * 4. Both recorded and the denominator positive -> `passed` or `failed`.
 *
 * The pass comparison is exact integer arithmetic: `score * 100` against
 * `passPercentage * totalQuestions`, so a rounded display percentage can never
 * decide the outcome. The displayed percentage is floored, which with integer
 * pass marks means a failed attempt never displays at or above the pass mark
 * and a passed attempt never displays below it.
 */
export function evaluateResult(input: {
  score: number;
  totalQuestions: number | null;
  passPercentage: number | null;
  answeredCount: number;
}): ResultEvaluation {
  const { score, totalQuestions, passPercentage, answeredCount } = input;
  const incorrectCount = answeredCount - score;

  if (totalQuestions === null) {
    return {
      percentage: null,
      incorrectCount,
      unansweredCount: null,
      passFail: "not_recorded",
    };
  }

  if (totalQuestions === 0) {
    return {
      percentage: null,
      incorrectCount,
      unansweredCount: Math.max(0, totalQuestions - answeredCount),
      passFail: "not_applicable",
    };
  }

  const percentage = Math.floor((score * 100) / totalQuestions);
  const unansweredCount = Math.max(0, totalQuestions - answeredCount);

  if (passPercentage === null) {
    return { percentage, incorrectCount, unansweredCount, passFail: "not_set" };
  }

  return {
    percentage,
    incorrectCount,
    unansweredCount,
    passFail: score * 100 >= passPercentage * totalQuestions ? "passed" : "failed",
  };
}

/**
 * This user's submitted attempt on the quiz with this slug, or null.
 *
 * One query. `"submittedAt" IS NOT NULL` plus the `userId` filter mean an
 * in-progress attempt, another user's attempt and an unknown slug all return
 * `null`; the page decides what to show from `getQuizBySlug`.
 *
 * The denominator and the pass mark are the attempt's own snapshots, so a later
 * change to the quiz never alters a stored result. `answeredCount` is the number
 * of stored answer rows.
 */
export async function getAttemptResult(
  userId: string,
  slug: string,
): Promise<AttemptResult | null> {
  const rows = await prisma.$queryRaw<AttemptResultRow[]>`
    SELECT "Attempt"."id"              AS "attemptId",
           "Quiz"."slug"              AS "slug",
           "Quiz"."title"             AS "title",
           "Attempt"."score"          AS "score",
           "Attempt"."shareToken"     AS "shareToken",
           "Attempt"."submittedAt"    AS "submittedAt",
           "Attempt"."totalQuestions" AS "total",
           "Attempt"."passPercentage" AS "passPercentage",
           (SELECT count(*)::int
              FROM "AttemptAnswer"
             WHERE "AttemptAnswer"."attemptId" = "Attempt"."id") AS "answeredCount",
           GREATEST(0, EXTRACT(EPOCH FROM ("Attempt"."submittedAt" - "Attempt"."startedAt")))::int
             AS "durationSeconds",
           (now() >= "Quiz"."closesAt") AS "isClosed"
    FROM "Attempt"
    JOIN "Quiz" ON "Quiz"."id" = "Attempt"."quizId"
    WHERE "Attempt"."userId" = ${userId}::text
      AND "Quiz"."slug" = ${slug}::text
      AND "Attempt"."submittedAt" IS NOT NULL
    LIMIT 1
  `;

  if (rows.length === 0) {
    return null;
  }

  const row = rows[0];

  // A submitted attempt always has a score and a share token. The snapshots are
  // optional, but when present they must be valid. Anything else is an
  // inconsistent stored row: report it without leaking the values.
  if (
    row.score === null ||
    !Number.isSafeInteger(row.score) ||
    row.score < 0 ||
    row.score > row.answeredCount
  ) {
    throw new Error(RESULT_UNREADABLE_MESSAGE);
  }
  if (row.shareToken === null || row.shareToken.length === 0) {
    throw new Error(RESULT_UNREADABLE_MESSAGE);
  }
  if (row.total !== null) {
    if (!Number.isSafeInteger(row.total) || row.total < 0) {
      throw new Error(RESULT_UNREADABLE_MESSAGE);
    }
    if (row.score > row.total || row.answeredCount > row.total) {
      throw new Error(RESULT_UNREADABLE_MESSAGE);
    }
  }
  if (
    row.passPercentage !== null &&
    (!Number.isInteger(row.passPercentage) ||
      row.passPercentage < 1 ||
      row.passPercentage > 100)
  ) {
    throw new Error(RESULT_UNREADABLE_MESSAGE);
  }

  return {
    attemptId: row.attemptId,
    slug: row.slug,
    title: row.title,
    score: row.score,
    total: row.total,
    passPercentage: row.passPercentage,
    answeredCount: row.answeredCount,
    shareToken: row.shareToken,
    durationSeconds: row.durationSeconds,
    submittedAt: row.submittedAt,
    isClosed: row.isClosed,
  };
}

/**
 * This user's submitted attempts, newest first. In-progress and expired
 * attempts (submittedAt IS NULL) can never appear because the SQL excludes them.
 *
 * `total` is the attempt's recorded question-count snapshot and is null for a
 * legacy attempt whose denominator was never recorded.
 */
export async function listMyResults(userId: string): Promise<ResultListItem[]> {
  const rows = await prisma.$queryRaw<ResultListRow[]>`
    SELECT "Quiz"."slug"              AS "slug",
           "Quiz"."title"             AS "title",
           "Attempt"."score"          AS "score",
           "Attempt"."submittedAt"    AS "submittedAt",
           "Attempt"."totalQuestions" AS "total"
    FROM "Attempt"
    JOIN "Quiz" ON "Quiz"."id" = "Attempt"."quizId"
    WHERE "Attempt"."userId" = ${userId}::text
      AND "Attempt"."submittedAt" IS NOT NULL
    ORDER BY "Attempt"."submittedAt" DESC, "Quiz"."title" ASC
  `;

  return rows.map((row) => ({
    slug: row.slug,
    title: row.title,
    // Narrowed the same way as getAttemptResult: a submitted attempt has a score.
    score: row.score === null ? 0 : row.score,
    total: row.total,
    submittedAt: row.submittedAt,
  }));
}

/**
 * Seconds as a completion time: 0 -> "0:00", 702 -> "11:42", 3669 -> "1:01:09".
 * Pure function: no database, no clock.
 */
export function formatDuration(seconds: number): string {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = total % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
  }

  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

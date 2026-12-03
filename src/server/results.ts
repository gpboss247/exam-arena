import { prisma } from "./db";

/**
 * Result data for the result page and My Results (server only). Plain module:
 * no Next.js imports and no `use server` directive.
 *
 * Closure (`isClosed`) and submission decisions come from the database clock,
 * never from `new Date()`. Explicit column lists only: nothing here selects
 * `isCorrect`, an answer key or a per-question result, so no correctness data
 * can reach a component, a prop or the rendered HTML.
 */

export type AttemptResult = {
  readonly attemptId: string;
  readonly slug: string;
  readonly title: string;
  readonly score: number;
  readonly total: number;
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
  readonly total: number;
  readonly submittedAt: Date;
};

/** The schema allows a null score and share token, so rows are narrowed, never cast. */
type AttemptResultRow = {
  attemptId: string;
  slug: string;
  title: string;
  score: number | null;
  total: number;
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
  total: number;
  submittedAt: Date;
};

/** Sanitised: no id, score or token ever appears in the message. */
const RESULT_UNREADABLE_MESSAGE = "This attempt's stored result could not be loaded.";

/**
 * This user's submitted attempt on the quiz with this slug, or null.
 *
 * One query. `"submittedAt" IS NOT NULL` plus the `userId` filter mean an
 * in-progress attempt, another user's attempt and an unknown slug all return
 * `null`; the page decides what to show from `getQuizBySlug`.
 */
export async function getAttemptResult(
  userId: string,
  slug: string,
): Promise<AttemptResult | null> {
  const rows = await prisma.$queryRaw<AttemptResultRow[]>`
    SELECT "Attempt"."id"          AS "attemptId",
           "Quiz"."slug"          AS "slug",
           "Quiz"."title"         AS "title",
           "Attempt"."score"      AS "score",
           "Attempt"."shareToken" AS "shareToken",
           "Attempt"."submittedAt" AS "submittedAt",
           (SELECT count(*)::int
              FROM "Question"
             WHERE "Question"."quizId" = "Quiz"."id") AS "total",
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

  // A submitted attempt always has a score and a share token. Anything else is
  // an inconsistent stored row: report it without leaking the values.
  if (
    row.score === null ||
    !Number.isSafeInteger(row.score) ||
    row.score < 0 ||
    row.score > row.total
  ) {
    throw new Error(RESULT_UNREADABLE_MESSAGE);
  }
  if (row.shareToken === null || row.shareToken.length === 0) {
    throw new Error(RESULT_UNREADABLE_MESSAGE);
  }

  return {
    attemptId: row.attemptId,
    slug: row.slug,
    title: row.title,
    score: row.score,
    total: row.total,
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
 */
export async function listMyResults(userId: string): Promise<ResultListItem[]> {
  const rows = await prisma.$queryRaw<ResultListRow[]>`
    SELECT "Quiz"."slug"            AS "slug",
           "Quiz"."title"           AS "title",
           "Attempt"."score"        AS "score",
           "Attempt"."submittedAt"  AS "submittedAt",
           (SELECT count(*)::int
              FROM "Question"
             WHERE "Question"."quizId" = "Quiz"."id") AS "total"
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

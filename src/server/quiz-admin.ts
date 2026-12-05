import { prisma } from "./db";

/**
 * Quiz administration for the demo scripts (server only). Plain module: no
 * Next.js imports and no `use server` directive.
 *
 * Used ONLY by scripts/quiz-close.ts, scripts/quiz-reopen.ts and the tests.
 * Nothing under `src/app` or `src/components` imports this module, so no page,
 * route handler, Server Action or component can close or reopen a quiz: the
 * only way in is the command line.
 *
 * Both statements write one row and one column only, `"closesAt"`, matched by
 * the unique `"slug"` (a bound parameter, never concatenated). `isClosed` is
 * `now() >= "closesAt"` evaluated in the same statement as the write, so it
 * shares one database `now()` and never uses the app server clock.
 */

export type QuizClosure = {
  slug: string;
  closesAt: Date;
  isClosed: boolean;
};

/**
 * Close a quiz now. The one-second offset avoids a rounding edge: `closesAt` is
 * stored with millisecond precision and could round up past a `now()` taken a
 * fraction of a millisecond later.
 *
 * Returns null when no quiz has that slug; nothing is written in that case.
 */
export async function closeQuiz(slug: string): Promise<QuizClosure | null> {
  const rows = await prisma.$queryRaw<QuizClosure[]>`
    UPDATE "Quiz"
    SET "closesAt" = now() - interval '1 second'
    WHERE "slug" = ${slug}::text
    RETURNING "slug"                AS "slug",
              "closesAt"            AS "closesAt",
              (now() >= "closesAt") AS "isClosed"
  `;

  return rows.length > 0 ? rows[0] : null;
}

/**
 * Reopen a quiz: `closesAt` = 365 days ahead (SPEC D12).
 *
 * Returns null when no quiz has that slug; nothing is written in that case.
 */
export async function reopenQuiz(slug: string): Promise<QuizClosure | null> {
  const rows = await prisma.$queryRaw<QuizClosure[]>`
    UPDATE "Quiz"
    SET "closesAt" = now() + interval '365 days'
    WHERE "slug" = ${slug}::text
    RETURNING "slug"                AS "slug",
              "closesAt"            AS "closesAt",
              (now() >= "closesAt") AS "isClosed"
  `;

  return rows.length > 0 ? rows[0] : null;
}

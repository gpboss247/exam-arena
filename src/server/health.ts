import { prisma } from "./db";

/**
 * Database keep-alive check for the daily health request (server only). Plain
 * module: no Next.js imports and no `use server` directive.
 *
 * It runs one parameterless query against a real table so the request makes the
 * database do real work, which is what helps keep a free Supabase project from
 * pausing after a week of low activity. The count is never returned or logged,
 * and a database error is allowed to propagate to the caller.
 */

type HealthRow = {
  quizCount: number;
};

/** True when the query returned a row. The count itself never leaves this function. */
export async function checkDatabase(): Promise<boolean> {
  const rows = await prisma.$queryRaw<HealthRow[]>`
    SELECT count(*)::int AS "quizCount" FROM "Quiz"
  `;

  return rows.length > 0;
}

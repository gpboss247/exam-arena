import { randomBytes } from "node:crypto";

import { z } from "zod";

import { Prisma } from "../generated/prisma/client";

import { prisma } from "./db";

/**
 * Submission and scoring (server only). Plain module: no Next.js imports and
 * no `use server` directive.
 *
 * The attempt is identified by `userId` and `slug` only, never by an attempt ID
 * supplied by a caller, so one student cannot submit another student's attempt.
 *
 * The browser timer is cosmetic. Acceptance is decided by one SQL UPDATE inside
 * a transaction, using the database clock (`clock_timestamp()`), the
 * `submittedAt IS NULL` predicate and the deadline. The score is computed in
 * that same statement from the submitted (option, question) pairs, because the
 * answer rows do not exist yet at that point.
 *
 * Nothing returned here contains `isCorrect`, a per-question result or an
 * answer key.
 */

export type SubmitAttemptResult =
  | {
      status: "submitted";
      attemptId: string;
      slug: string;
      score: number;
      total: number;
      shareToken: string;
    }
  | {
      status: "already_submitted";
      attemptId: string;
      slug: string;
      score: number;
      total: number;
      shareToken: string;
    }
  | { status: "deadline_passed"; slug: string }
  | { status: "invalid_answers"; slug: string }
  | { status: "not_found" };

/** Zod strips unknown item keys (score, isCorrect, ...) by default in Zod 4. */
const answerItemSchema = z.object({
  questionId: z.string(),
  optionId: z.string(),
});

const answersSchema = z.array(answerItemSchema).max(200);

type ValidatedAnswer = { readonly questionId: string; readonly optionId: string };

/** Rows returned by the authoritative UPDATE. `score` is nullable in the schema. */
type SubmissionGateRow = {
  id: string;
  score: number | null;
};

/** Rows returned by the answer-ownership check: identifiers only, never correctness. */
type OwnershipRow = {
  optionId: string;
  questionId: string;
};

/** The pre-check needs the attempt's state, the quiz's time limit and the question count. */
type AttemptContextRow = {
  attemptId: string;
  submittedAt: Date | null;
  deadlinePassed: boolean;
  score: number | null;
  shareToken: string | null;
};

type QuestionCountRow = {
  total: number;
};

const INTEGRITY_MESSAGE =
  "This attempt's stored result is inconsistent. Please contact support.";
const RESULTS_UNAVAILABLE_MESSAGE =
  "This attempt's result could not be loaded. Please try again.";

/** Transaction timeout: the database is remote, so allow well over the default. */
const TRANSACTION_TIMEOUT_MS = 20000;

/**
 * Validate the submitted structure. Returns null when the input is invalid:
 * not an array, more than 200 items, a malformed item, or a duplicate
 * question. An empty array is valid and scores 0.
 */
function validateAnswers(answers: unknown): ValidatedAnswer[] | null {
  const parsed = answersSchema.safeParse(answers);
  if (!parsed.success) {
    return null;
  }

  const seenQuestionIds = new Set<string>();
  for (const item of parsed.data) {
    if (seenQuestionIds.has(item.questionId)) {
      return null;
    }
    seenQuestionIds.add(item.questionId);
  }

  return parsed.data.map((item) => ({ questionId: item.questionId, optionId: item.optionId }));
}

/** This user's attempt on the quiz with this slug, with the database's verdict. */
async function findAttemptContext(userId: string, slug: string): Promise<AttemptContextRow | null> {
  const rows = await prisma.$queryRaw<AttemptContextRow[]>`
    SELECT "Attempt"."id"                                            AS "attemptId",
           "Attempt"."submittedAt"                                   AS "submittedAt",
           (clock_timestamp() > "Attempt"."deadlineAt")              AS "deadlinePassed",
           "Attempt"."score"                                         AS "score",
           "Attempt"."shareToken"                                    AS "shareToken"
    FROM "Attempt"
    JOIN "Quiz" ON "Quiz"."id" = "Attempt"."quizId"
    WHERE "Attempt"."userId" = ${userId}
      AND "Quiz"."slug" = ${slug}
    LIMIT 1
  `;

  return rows.length > 0 ? rows[0] : null;
}

async function countQuizQuestions(slug: string): Promise<number | null> {
  const rows = await prisma.$queryRaw<QuestionCountRow[]>`
    SELECT COUNT(*)::int AS "total"
    FROM "Question"
    JOIN "Quiz" ON "Quiz"."id" = "Question"."quizId"
    WHERE "Quiz"."slug" = ${slug}
  `;

  return rows.length > 0 ? rows[0].total : null;
}

/**
 * Which of the submitted options actually belong to the submitted questions in
 * this quiz. Selects identifiers only: no `isCorrect`, no option or question text.
 * Skipped for an empty answer list so `Prisma.join` is never called with [].
 */
async function findOwnedOptions(
  slug: string,
  answers: readonly ValidatedAnswer[],
): Promise<OwnershipRow[]> {
  if (answers.length === 0) {
    return [];
  }

  const optionIds = answers.map((answer) => answer.optionId);

  return prisma.$queryRaw<OwnershipRow[]>`
    SELECT "Option"."id"         AS "optionId",
           "Option"."questionId" AS "questionId"
    FROM "Option"
    JOIN "Question" ON "Question"."id" = "Option"."questionId"
    JOIN "Quiz"     ON "Quiz"."id"     = "Question"."quizId"
    WHERE "Quiz"."slug" = ${slug}
      AND "Option"."id" IN (${Prisma.join(optionIds, ", ")})
  `;
}

/**
 * The authoritative score expression, evaluated inside the UPDATE that stamps
 * `submittedAt`. It must NOT read "AttemptAnswer": those rows are inserted only
 * after this UPDATE succeeds, so at this moment they do not exist yet.
 *
 * The submitted pairs are the source of truth. One tuple per answer keeps the
 * option bound to its own question, `q."quizId" = a."quizId"` keeps the
 * question inside the attempt's quiz, and COUNT(DISTINCT q."id") awards at most
 * one point per question.
 */
function buildScoreExpression(answers: readonly ValidatedAnswer[]): Prisma.Sql {
  if (answers.length === 0) {
    // Literal 0: never build an empty IN () list and never call Prisma.join([]).
    return Prisma.sql`0`;
  }

  const tuples = answers.map(
    (answer) => Prisma.sql`(${answer.optionId}, ${answer.questionId})`,
  );

  return Prisma.sql`COALESCE((
      SELECT COUNT(DISTINCT q."id")::int
      FROM "Option" AS o
      JOIN "Question" AS q ON q."id" = o."questionId"
      WHERE q."quizId" = a."quizId"
        AND o."isCorrect" = true
        AND (o."id", o."questionId") IN (${Prisma.join(tuples, ", ")})
    ), 0)`;
}

/**
 * Narrow a stored result before it is returned. The schema allows a null score
 * and share token, so both are checked rather than cast.
 */
function readStoredResult(
  score: number | null,
  shareToken: string | null,
  total: number,
): { score: number; shareToken: string } {
  if (score === null || !Number.isSafeInteger(score) || score < 0 || score > total) {
    throw new Error(INTEGRITY_MESSAGE);
  }
  if (shareToken === null || shareToken.length === 0) {
    throw new Error(INTEGRITY_MESSAGE);
  }

  return { score, shareToken };
}

/** Narrow the score returned by the authoritative UPDATE. */
function readGatedScore(score: number | null, total: number): number {
  if (score === null || !Number.isSafeInteger(score) || score < 0 || score > total) {
    throw new Error(INTEGRITY_MESSAGE);
  }

  return score;
}

/**
 * Submit this user's attempt on the quiz with this slug.
 *
 * Order (see the phase specification): validate the structure, run the
 * advisory pre-check, verify option ownership, then run the authoritative
 * UPDATE as the first statement inside an interactive transaction and insert
 * the answer rows in the same transaction.
 */
export async function submitAttempt(
  userId: string,
  slug: string,
  answers: unknown,
): Promise<SubmitAttemptResult> {
  // 1. Structure and duplicate questions. Unknown item keys are already stripped.
  const validated = validateAnswers(answers);
  if (validated === null) {
    return { status: "invalid_answers", slug };
  }

  // 2. Advisory pre-check. No attempt or no quiz: nothing to submit.
  const context = await findAttemptContext(userId, slug);
  if (context === null) {
    return { status: "not_found" };
  }

  const total = await countQuizQuestions(slug);
  if (total === null) {
    return { status: "not_found" };
  }

  if (context.submittedAt !== null) {
    const stored = readStoredResult(context.score, context.shareToken, total);
    return {
      status: "already_submitted",
      attemptId: context.attemptId,
      slug,
      score: stored.score,
      total,
      shareToken: stored.shareToken,
    };
  }

  if (context.deadlinePassed) {
    return { status: "deadline_passed", slug };
  }

  // 3. Every (questionId, optionId) pair must belong to this quiz, and the
  //    option must belong to that exact question. Nothing is written on failure,
  //    so the attempt stays in progress for a corrected retry.
  const owned = await findOwnedOptions(slug, validated);
  const ownedPairs = new Set(owned.map((row) => `${row.optionId}\u0000${row.questionId}`));
  const allOwned = validated.every((answer) =>
    ownedPairs.has(`${answer.optionId}\u0000${answer.questionId}`),
  );
  if (!allOwned) {
    return { status: "invalid_answers", slug };
  }

  // 4. A fresh unguessable share token for an accepted attempt.
  const shareToken = randomBytes(16).toString("base64url");

  // 5. The authoritative gate. Its first statement is the UPDATE.
  //    - clock_timestamp(), not now(): now() is frozen at the start of the
  //      transaction, so it cannot detect a deadline that passes mid-transaction.
  //    - The UPDATE takes a row lock, so a second simultaneous submit waits; once
  //      the first commits, the second re-evaluates the predicate, `submittedAt`
  //      is no longer NULL, and it matches no row.
  const scoreExpression = buildScoreExpression(validated);

  const gated = await prisma.$transaction(
    async (tx) => {
      const rows = await tx.$queryRaw<SubmissionGateRow[]>`
        UPDATE "Attempt" AS a
        SET "submittedAt" = clock_timestamp(),
            "score"       = ${scoreExpression},
            "shareToken"  = ${shareToken}
        FROM "Quiz" AS qz
        WHERE qz."slug"        = ${slug}
          AND a."quizId"       = qz."id"
          AND a."userId"       = ${userId}
          AND a."submittedAt" IS NULL
          AND clock_timestamp() <= a."deadlineAt"
        RETURNING a."id", a."score"
      `;

      if (rows.length === 0) {
        return null;
      }

      const row = rows[0];
      const score = readGatedScore(row.score, total);

      // 6. Answers are written only after the UPDATE succeeded, in the same
      //    transaction, so a failed insert rolls the timestamp and score back.
      if (validated.length > 0) {
        await tx.attemptAnswer.createMany({
          data: validated.map((answer) => ({
            attemptId: row.id,
            questionId: answer.questionId,
            optionId: answer.optionId,
          })),
        });
      }

      return { attemptId: row.id, score };
    },
    { timeout: TRANSACTION_TIMEOUT_MS },
  );

  if (gated !== null) {
    return {
      status: "submitted",
      attemptId: gated.attemptId,
      slug,
      score: gated.score,
      total,
      shareToken,
    };
  }

  // 7. No row: another request won the race, the deadline passed, or the attempt
  //    vanished. Decide from a fresh read; never write a second time.
  const afterGate = await findAttemptContext(userId, slug);
  if (afterGate === null) {
    return { status: "not_found" };
  }

  if (afterGate.submittedAt !== null) {
    const stored = readStoredResult(afterGate.score, afterGate.shareToken, total);
    return {
      status: "already_submitted",
      attemptId: afterGate.attemptId,
      slug,
      score: stored.score,
      total,
      shareToken: stored.shareToken,
    };
  }

  if (afterGate.deadlinePassed) {
    return { status: "deadline_passed", slug };
  }

  // Still in progress with no accepted submit: nothing was written, so this is
  // a state the service cannot explain. Never report it as a success.
  throw new Error(RESULTS_UNAVAILABLE_MESSAGE);
}


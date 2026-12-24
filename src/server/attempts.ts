import { prisma } from "./db";

/**
 * Attempt data for the active quiz screen. Plain module: no Next.js imports.
 *
 * Every time decision (starting, deadline, expiry) is made with the database
 * clock inside the SQL statement that reads or writes the row (SPEC D4, D5,
 * D7, D8). No deadline is ever calculated with `new Date()`.
 *
 * Three database clock functions are used, and the distinction matters:
 * - `now()` for single-statement reads and read-only closure flags; it is
 *   frozen at the start of a transaction, so it is never used inside the
 *   attempt-creation transaction.
 * - `statement_timestamp()` for `startedAt` and `deadlineAt` in the attempt
 *   INSERT, so both values share one instant and the timer begins after the
 *   Quiz row lock is acquired, not at transaction start.
 * - `clock_timestamp()` for the post-lock closure check and for the closure
 *   predicate inside the INSERT itself, because locking cannot stop time from
 *   advancing.
 *
 * Nothing here selects `isCorrect`, any answer-key text or any field that could
 * reveal which option is correct, so exam data sent to the browser is
 * answer-free.
 */

export type StartAttemptResult =
  | { status: "started"; attemptId: string; slug: string }
  | { status: "resumed"; attemptId: string; slug: string }
  | { status: "already_used"; reason: "submitted" | "expired"; slug: string }
  | { status: "quiz_closed"; slug: string }
  | { status: "not_found" };

export type ExamOption = {
  id: string;
  position: number;
  text: string;
};

export type ExamQuestion = {
  id: string;
  position: number;
  text: string;
  options: ExamOption[];
};

export type ExamData = {
  attemptId: string;
  slug: string;
  title: string;
  timeLimitSeconds: number;
  secondsRemaining: number;
  questions: ExamQuestion[];
};

/** The sanitized message for the one state that must never happen silently. */
const UNEXPECTED_START_MESSAGE = "Attempt could not be created. Please try again.";

type AttemptState = "in_progress" | "submitted" | "expired";

type AttemptStateRow = {
  id: string;
  attemptState: string;
};

type LockedQuizRow = {
  id: string;
};

type ClosureRow = {
  isClosed: boolean;
};

type QuestionTotalRow = {
  total: number;
};

/**
 * The outcome of one attempt-creation transaction.
 *
 * `refused` carries `isClosed` from the locked Quiz row, so a closure refusal
 * can be told apart from an existing-attempt conflict without another lock.
 */
type InsertAttemptOutcome =
  | { kind: "inserted"; attemptId: string }
  | { kind: "not_found" }
  | { kind: "refused"; isClosed: boolean };

/** Transaction timeout: the database is remote, so allow well over the default. */
const TRANSACTION_TIMEOUT_MS = 20000;

type ExamHeadRow = {
  attemptId: string;
  title: string;
  timeLimitSeconds: number;
  secondsRemaining: number;
};

type ExamQuestionRow = {
  id: string;
  position: number;
  text: string;
};

type ExamOptionRow = {
  id: string;
  questionId: string;
  position: number;
  text: string;
};

/**
 * Acquire the Quiz row lock, take the snapshots and create the attempt
 * (SPEC D4, D8, D13, section 12).
 *
 * One interactive transaction, in this exact order:
 *
 * 1. `SELECT ... FOR SHARE` on the Quiz row, by slug. There is deliberately no
 *    closure predicate here: this statement exists to take the lock.
 * 2. Early closure refusal, using `clock_timestamp()` AFTER the lock, so a lock
 *    wait can never let a closed quiz accept a late start.
 * 3. Count the quiz's questions while holding the same lock.
 * 4. One atomic `INSERT ... SELECT` carrying both snapshots. `startedAt` and
 *    `deadlineAt` both come from the same `statement_timestamp()`, so they share
 *    one instant and the timer starts after lock acquisition, not at transaction
 *    start. `now()` is never used here: it is frozen at transaction start.
 *    The INSERT also enforces `clock_timestamp() < q."closesAt"` on the locked
 *    row. Locking prevents concurrent changes to `closesAt` but cannot stop time
 *    advancing, so the INSERT itself is the final authoritative closure gate.
 * 5. No row inserted means either the final closure gate refused it or an
 *    existing attempt conflicted. The locked row is read once more to tell the
 *    two apart; the caller keeps its existing "existing attempt first" order.
 *
 * `FOR SHARE` conflicts with the `FOR UPDATE` taken by any transaction that
 * modifies quiz content, so content and attempt creation are serialised on this
 * row, while two concurrent attempt creations do not block each other.
 * `ON CONFLICT ("userId", "quizId") DO NOTHING` preserves the one-attempt rule.
 */
async function insertAttempt(
  attemptId: string,
  userId: string,
  slug: string,
): Promise<InsertAttemptOutcome> {
  return prisma.$transaction(
    async (tx): Promise<InsertAttemptOutcome> => {
      // 1. Lock the Quiz row. No closure predicate in this query.
      const locked = await tx.$queryRaw<LockedQuizRow[]>`
        SELECT "id"
        FROM "Quiz"
        WHERE "slug" = ${slug}::text
        FOR SHARE
      `;

      if (locked.length === 0) {
        return { kind: "not_found" };
      }

      const quizId = locked[0].id;

      // 2. Early refusal check, after the lock, with the wall clock.
      const closure = await tx.$queryRaw<ClosureRow[]>`
        SELECT (clock_timestamp() >= "closesAt") AS "isClosed"
        FROM "Quiz"
        WHERE "id" = ${quizId}::text
      `;

      if (closure[0].isClosed) {
        return { kind: "refused", isClosed: true };
      }

      // 3. Question-count snapshot, read under the same lock.
      const counted = await tx.$queryRaw<QuestionTotalRow[]>`
        SELECT count(*)::int AS "total"
        FROM "Question"
        WHERE "quizId" = ${quizId}::text
      `;

      // 4. One atomic INSERT ... SELECT: both snapshots, one shared
      //    statement_timestamp() and the final closure gate on the locked row.
      const rows = await tx.$queryRaw<{ id: string }[]>`
        INSERT INTO "Attempt"
          ("id", "userId", "quizId", "startedAt", "deadlineAt",
           "totalQuestions", "passPercentage")
        SELECT ${attemptId}::text,
               ${userId}::text,
               q."id",
               statement_timestamp(),
               statement_timestamp() + q."timeLimitSeconds" * interval '1 second',
               ${counted[0].total}::int,
               q."passPercentage"
        FROM "Quiz" AS q
        WHERE q."id" = ${quizId}::text
          AND clock_timestamp() < q."closesAt"
        ON CONFLICT ("userId", "quizId") DO NOTHING
        RETURNING "id"
      `;

      if (rows.length > 0) {
        return { kind: "inserted", attemptId: rows[0].id };
      }

      // 5. Nothing inserted: closure refusal or existing-attempt conflict.
      const after = await tx.$queryRaw<ClosureRow[]>`
        SELECT (clock_timestamp() >= "closesAt") AS "isClosed"
        FROM "Quiz"
        WHERE "id" = ${quizId}::text
      `;

      return { kind: "refused", isClosed: after[0].isClosed };
    },
    { timeout: TRANSACTION_TIMEOUT_MS },
  );
}

/** This user's attempt on the quiz with its state computed by the database. */
async function findAttemptState(
  userId: string,
  slug: string,
): Promise<{ id: string; state: AttemptState } | null> {
  const rows = await prisma.$queryRaw<AttemptStateRow[]>`
    SELECT "Attempt"."id" AS "id",
           CASE
             WHEN "Attempt"."submittedAt" IS NOT NULL THEN 'submitted'
             WHEN now() > "Attempt"."deadlineAt" THEN 'expired'
             ELSE 'in_progress'
           END AS "attemptState"
    FROM "Attempt"
    JOIN "Quiz" ON "Quiz"."id" = "Attempt"."quizId"
    WHERE "Attempt"."userId" = ${userId}
      AND "Quiz"."slug" = ${slug}
    LIMIT 1
  `;

  if (rows.length === 0) {
    return null;
  }

  const row = rows[0];
  if (row.attemptState === "submitted" || row.attemptState === "expired" || row.attemptState === "in_progress") {
    return { id: row.id, state: row.attemptState };
  }

  // Never guess an attempt state: a wrong answer here could reuse an attempt.
  throw new Error("Unexpected attempt state returned by the database.");
}

/** The refusal implied by this user's existing attempt, or null when there is none. */
async function existingAttemptResult(
  userId: string,
  slug: string,
): Promise<StartAttemptResult | null> {
  const existing = await findAttemptState(userId, slug);

  if (existing?.state === "in_progress") {
    return { status: "resumed", attemptId: existing.id, slug };
  }
  if (existing?.state === "submitted") {
    return { status: "already_used", reason: "submitted", slug };
  }
  if (existing?.state === "expired") {
    return { status: "already_used", reason: "expired", slug };
  }

  return null;
}

/**
 * Create the user's attempt, or explain why it cannot be created.
 *
 * Only the `startQuiz` Server Action calls this, so an attempt is never
 * created while rendering a page or on a GET request (link prefetching must
 * not start a timer).
 *
 * Order matters and is unchanged: an existing attempt is always resolved first,
 * so a closed quiz refuses only NEW attempts and an attempt already in progress
 * still resumes (SPEC D8, D6).
 */
export async function startAttempt(userId: string, slug: string): Promise<StartAttemptResult> {
  // 1. One transaction: lock the Quiz row, take both snapshots and insert.
  const first = await insertAttempt(crypto.randomUUID(), userId, slug);

  if (first.kind === "inserted") {
    return { status: "started", attemptId: first.attemptId, slug };
  }
  if (first.kind === "not_found") {
    return { status: "not_found" };
  }

  // 2. Nothing was inserted. Existing attempt FIRST: a closed quiz refuses only
  //    NEW attempts, so an attempt already in progress must still resume.
  const existing = await existingAttemptResult(userId, slug);
  if (existing) {
    return existing;
  }

  // 3. No attempt. The transaction reported the quiz as closed, so refuse.
  if (first.isClosed) {
    return { status: "quiz_closed", slug };
  }

  // 4. Open quiz, no attempt, no row inserted: retry the same transaction once.
  const retried = await insertAttempt(crypto.randomUUID(), userId, slug);
  if (retried.kind === "inserted") {
    return { status: "started", attemptId: retried.attemptId, slug };
  }
  if (retried.kind === "not_found") {
    return { status: "not_found" };
  }

  // 5. Retry inserted nothing: recheck the attempt and the closure before deciding.
  const afterRetry = await existingAttemptResult(userId, slug);
  if (afterRetry) {
    return afterRetry;
  }
  if (retried.isClosed) {
    return { status: "quiz_closed", slug };
  }

  // Open quiz, no attempt, no row created: inconsistent. Never misreport it as not_found.
  throw new Error(UNEXPECTED_START_MESSAGE);
}

/**
 * Everything the exam screen needs, or null unless this user has an attempt on
 * the quiz that is still in progress (not submitted and now() <= deadlineAt).
 *
 * Explicit select lists only: no `isCorrect`, no other attempt's data.
 */
export async function getExamData(userId: string, slug: string): Promise<ExamData | null> {
  const head = await prisma.$queryRaw<ExamHeadRow[]>`
    SELECT "Attempt"."id" AS "attemptId",
           "Quiz"."title" AS "title",
           "Quiz"."timeLimitSeconds" AS "timeLimitSeconds",
           GREATEST(0, FLOOR(EXTRACT(EPOCH FROM ("Attempt"."deadlineAt" - now()))))::int AS "secondsRemaining"
    FROM "Attempt"
    JOIN "Quiz" ON "Quiz"."id" = "Attempt"."quizId"
    WHERE "Attempt"."userId" = ${userId}
      AND "Quiz"."slug" = ${slug}
      AND "Attempt"."submittedAt" IS NULL
      AND now() <= "Attempt"."deadlineAt"
    LIMIT 1
  `;

  if (head.length === 0) {
    return null;
  }

  const row = head[0];

  const questions = await prisma.$queryRaw<ExamQuestionRow[]>`
    SELECT "Question"."id" AS "id",
           "Question"."position" AS "position",
           "Question"."text" AS "text"
    FROM "Question"
    JOIN "Quiz" ON "Quiz"."id" = "Question"."quizId"
    WHERE "Quiz"."slug" = ${slug}
    ORDER BY "Question"."position" ASC
  `;

  const options = await prisma.$queryRaw<ExamOptionRow[]>`
    SELECT "Option"."id" AS "id",
           "Option"."questionId" AS "questionId",
           "Option"."position" AS "position",
           "Option"."text" AS "text"
    FROM "Option"
    JOIN "Question" ON "Question"."id" = "Option"."questionId"
    JOIN "Quiz" ON "Quiz"."id" = "Question"."quizId"
    WHERE "Quiz"."slug" = ${slug}
    ORDER BY "Question"."position" ASC, "Option"."position" ASC
  `;

  const optionsByQuestion = new Map<string, ExamOption[]>();
  for (const option of options) {
    const entry: ExamOption = { id: option.id, position: option.position, text: option.text };
    const list = optionsByQuestion.get(option.questionId);
    if (list) {
      list.push(entry);
    } else {
      optionsByQuestion.set(option.questionId, [entry]);
    }
  }

  return {
    attemptId: row.attemptId,
    slug,
    title: row.title,
    timeLimitSeconds: row.timeLimitSeconds,
    secondsRemaining: row.secondsRemaining,
    questions: questions.map((question) => ({
      id: question.id,
      position: question.position,
      text: question.text,
      options: optionsByQuestion.get(question.id) ?? [],
    })),
  };
}

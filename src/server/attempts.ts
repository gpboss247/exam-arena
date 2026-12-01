import { prisma } from "./db";

/**
 * Attempt data for the active quiz screen. Plain module: no Next.js imports.
 *
 * Every time decision (starting, deadline, expiry) is made with the database
 * clock (`now()`) inside the SQL statement that reads or writes the row
 * (SPEC D4, D5, D7, D8). No deadline is ever calculated with `new Date()`.
 *
 * Nothing here selects `isCorrect` or any field that could reveal which option
 * is correct, so exam data sent to the browser is answer-free.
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

type QuizClosureRow = {
  isClosed: boolean;
};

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
 * The single atomic start statement (SPEC D4, D8).
 *
 * - The quiz closing check (`now() < "closesAt"`) is part of this INSERT, so a
 *   closed quiz can never receive a new attempt.
 * - `"startedAt"` and `"deadlineAt"` both come from `now()` in this statement,
 *   so they share one instant: deadline = started + timeLimitSeconds.
 * - `ON CONFLICT ("userId", "quizId") DO NOTHING` handles the double click or
 *   two simultaneous starts without catching a unique-constraint error.
 * - Prisma-side defaults are not database defaults, so the id is generated here.
 */
async function insertAttempt(
  attemptId: string,
  userId: string,
  slug: string,
): Promise<{ id: string } | null> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    INSERT INTO "Attempt" ("id", "userId", "quizId", "startedAt", "deadlineAt")
    SELECT ${attemptId}::text,
           ${userId}::text,
           "Quiz"."id",
           now(),
           now() + "Quiz"."timeLimitSeconds" * interval '1 second'
    FROM "Quiz"
    WHERE "Quiz"."slug" = ${slug}
      AND now() < "Quiz"."closesAt"
    ON CONFLICT ("userId", "quizId") DO NOTHING
    RETURNING "id"
  `;

  return rows.length > 0 ? rows[0] : null;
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

/** Whether the quiz exists and whether it has closed, decided by the database clock. */
async function findQuizClosure(slug: string): Promise<{ isClosed: boolean } | null> {
  const rows = await prisma.$queryRaw<QuizClosureRow[]>`
    SELECT (now() >= "Quiz"."closesAt") AS "isClosed"
    FROM "Quiz"
    WHERE "Quiz"."slug" = ${slug}
    LIMIT 1
  `;

  return rows.length > 0 ? { isClosed: rows[0].isClosed } : null;
}

/**
 * Create the user's attempt, or explain why it cannot be created.
 *
 * Only the `startQuiz` Server Action calls this, so an attempt is never
 * created while rendering a page or on a GET request (link prefetching must
 * not start a timer).
 */
export async function startAttempt(userId: string, slug: string): Promise<StartAttemptResult> {
  // 1. The one atomic INSERT.
  const inserted = await insertAttempt(crypto.randomUUID(), userId, slug);
  if (inserted) {
    return { status: "started", attemptId: inserted.id, slug };
  }

  // 2. Existing attempt FIRST: a closed quiz refuses only NEW attempts, so an
  //    attempt already in progress must still resume (SPEC D8, D6).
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

  // 3. No attempt: does the quiz exist, and is it closed?
  const quiz = await findQuizClosure(slug);
  if (!quiz) {
    return { status: "not_found" };
  }
  if (quiz.isClosed) {
    return { status: "quiz_closed", slug };
  }

  // 4. Quiz exists and is open but no row came back: retry the same statement once.
  const retried = await insertAttempt(crypto.randomUUID(), userId, slug);
  if (retried) {
    return { status: "started", attemptId: retried.id, slug };
  }

  // 5. Retry created nothing: recheck BOTH the attempt and the quiz before deciding.
  const afterRetry = await findAttemptState(userId, slug);
  if (afterRetry?.state === "in_progress") {
    return { status: "resumed", attemptId: afterRetry.id, slug };
  }
  if (afterRetry?.state === "submitted") {
    return { status: "already_used", reason: "submitted", slug };
  }
  if (afterRetry?.state === "expired") {
    return { status: "already_used", reason: "expired", slug };
  }

  // The quiz can close between step 3 and step 4; report that, not not-found.
  const quizAfterRetry = await findQuizClosure(slug);
  if (!quizAfterRetry) {
    return { status: "not_found" };
  }
  if (quizAfterRetry.isClosed) {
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

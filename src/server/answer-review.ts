import { prisma } from "./db";

/**
 * Answer review for a submitted attempt after its quiz has closed (server
 * only). Plain module: no Next.js imports and no `use server` directive.
 *
 * This is the ONLY query in the application that reads the correct option,
 * apart from the score expression in `submissions.ts`. The closure condition
 * `now() >= qz."closesAt"` is deliberately part of that same statement, not a
 * check in the page, so a page bug can never leak a correct answer: for an
 * open quiz the query returns no rows and no correctness value is ever formed.
 *
 * The attempt is identified by the signed-in `userId` and the quiz `slug`,
 * never by an attempt id supplied by a caller, so one student cannot read
 * another student's answers.
 */

export type AnswerReview = {
  title: string;
  score: number;
  /** Attempt.totalQuestions snapshot; null for a legacy attempt. */
  total: number | null;
  /** The number of questions actually present in this review. */
  questionCount: number;
  questions: {
    number: number;
    text: string;
    yourAnswer: string | null;
    correctAnswer: string;
    wasCorrect: boolean;
    /** Short explanation, or null when the question has none. */
    explanation: string | null;
  }[];
};

export type AnswerReviewResult =
  | { status: "available"; review: AnswerReview }
  | { status: "not_available" }
  | { status: "not_found" };

/** Rows from the review query. The LEFT JOINs can leave the option side NULL. */
type AnswerReviewRow = {
  score: number | null;
  totalQuestions: number | null;
  title: string;
  questionId: string;
  position: number;
  text: string;
  explanation: string | null;
  yourAnswer: string | null;
  correctAnswer: string | null;
  wasCorrect: boolean | null;
};

/** Rows from the diagnostic query: state only, no correctness anywhere. */
type ReviewStateRow = {
  attemptState: string;
};

/** Sanitised: no id, title, score or answer-key value ever appears here. */
const ANSWER_KEY_UNREADABLE_MESSAGE = "This answer key could not be read.";

/**
 * Why the review query returned no rows. Selects NO correctness data: no
 * `"Option"` table, no `isCorrect`, no question or option text.
 */
async function findReviewState(userId: string, slug: string): Promise<string | null> {
  const rows = await prisma.$queryRaw<ReviewStateRow[]>`
    SELECT CASE
             WHEN a."id" IS NULL          THEN 'no_attempt'
             WHEN a."submittedAt" IS NULL THEN 'not_submitted'
             ELSE 'submitted'
           END AS "attemptState"
    FROM "Quiz" AS qz
    LEFT JOIN "Attempt" AS a
           ON a."quizId" = qz."id"
          AND a."userId" = ${userId}::text
    WHERE qz."slug" = ${slug}::text
    LIMIT 1
  `;

  return rows.length > 0 ? rows[0].attemptState : null;
}

/** Whether the quiz exists and has closed, from the database clock. */
async function isQuizClosed(slug: string): Promise<boolean | null> {
  const rows = await prisma.$queryRaw<{ isClosed: boolean }[]>`
    SELECT (now() >= "Quiz"."closesAt") AS "isClosed"
    FROM "Quiz"
    WHERE "Quiz"."slug" = ${slug}::text
    LIMIT 1
  `;

  return rows.length > 0 ? rows[0].isClosed : null;
}

/**
 * The full review for this user's submitted attempt, or a state that reveals
 * nothing. The WHERE clause carries all four conditions, so "this user",
 * "this quiz", "submitted" and "closed" are enforced by the database.
 *
 * `q."explanation"` is selected here and nowhere else in the application, so an
 * explanation can only reach a student through this gated query.
 */
export async function getAnswerReview(
  userId: string,
  slug: string,
): Promise<AnswerReviewResult> {
  const rows = await prisma.$queryRaw<AnswerReviewRow[]>`
    SELECT a."score"                     AS "score",
           a."totalQuestions"            AS "totalQuestions",
           qz."title"                    AS "title",
           q."id"                        AS "questionId",
           q."position"                  AS "position",
           q."text"                      AS "text",
           q."explanation"               AS "explanation",
           chosen."text"                 AS "yourAnswer",
           correct."text"                AS "correctAnswer",
           (chosen."id" = correct."id")  AS "wasCorrect"
    FROM "Attempt" AS a
    JOIN "Quiz" AS qz      ON qz."id" = a."quizId"
    JOIN "Question" AS q   ON q."quizId" = qz."id"
    LEFT JOIN "AttemptAnswer" AS aa
           ON aa."attemptId" = a."id"
          AND aa."questionId" = q."id"
    LEFT JOIN "Option" AS chosen   ON chosen."id" = aa."optionId"
    LEFT JOIN "Option" AS correct  ON correct."questionId" = q."id"
                                  AND correct."isCorrect" = true
    WHERE a."userId" = ${userId}::text
      AND qz."slug" = ${slug}::text
      AND a."submittedAt" IS NOT NULL
      AND now() >= qz."closesAt"
    ORDER BY q."position" ASC, correct."position" ASC
  `;

  if (rows.length === 0) {
    // Zero rows is not proof of an unknown quiz: the INNER JOIN to "Question"
    // also yields nothing for a submitted, closed quiz with no questions.
    const state = await findReviewState(userId, slug);

    if (state === "no_attempt" || state === "not_submitted") {
      // No attempt at all, or in progress / expired without a submission.
      return { status: "not_found" };
    }
    if (state === "submitted") {
      // A submitted attempt on an open quiz is not reviewable yet. On a closed
      // quiz the only way to land here is that the quiz has no question rows,
      // so there is no answer key to read: never report an empty review.
      const quizClosed = await isQuizClosed(slug);
      if (quizClosed === false) {
        return { status: "not_available" };
      }

      throw new Error(ANSWER_KEY_UNREADABLE_MESSAGE);
    }

    // No such quiz.
    return { status: "not_found" };
  }

  // Group by question, preserving the position order the query returned. A
  // question with several correct options produces several joined rows.
  const groups = new Map<string, AnswerReviewRow[]>();
  for (const row of rows) {
    const list = groups.get(row.questionId);
    if (list) {
      list.push(row);
    } else {
      groups.set(row.questionId, [row]);
    }
  }

  const storedScore = rows[0].score;
  if (
    storedScore === null ||
    !Number.isSafeInteger(storedScore) ||
    storedScore < 0 ||
    storedScore > groups.size
  ) {
    throw new Error(ANSWER_KEY_UNREADABLE_MESSAGE);
  }

  // The recorded denominator, when the attempt has one, must agree with the
  // score it stored. A legacy attempt has none and keeps null.
  const totalQuestions = rows[0].totalQuestions;
  if (totalQuestions !== null) {
    if (
      !Number.isSafeInteger(totalQuestions) ||
      totalQuestions < 0 ||
      storedScore > totalQuestions
    ) {
      throw new Error(ANSWER_KEY_UNREADABLE_MESSAGE);
    }
  }

  const questions: AnswerReview["questions"] = [];
  let number = 0;

  for (const group of groups.values()) {
    number += 1;

    // No correct option, or several: never guess which one is the answer key.
    if (group.length !== 1) {
      throw new Error(ANSWER_KEY_UNREADABLE_MESSAGE);
    }

    const [row] = group;
    if (row.correctAnswer === null) {
      throw new Error(ANSWER_KEY_UNREADABLE_MESSAGE);
    }

    questions.push({
      number,
      text: row.text,
      yourAnswer: row.yourAnswer,
      correctAnswer: row.correctAnswer,
      // SQL NULL means the student left it blank, which is never correct.
      wasCorrect: row.wasCorrect === true,
      // A question without an explanation reports null; the page omits the panel.
      explanation: row.explanation,
    });
  }

  return {
    status: "available",
    review: {
      title: rows[0].title,
      score: storedScore,
      total: totalQuestions,
      questionCount: questions.length,
      questions,
    },
  };
}

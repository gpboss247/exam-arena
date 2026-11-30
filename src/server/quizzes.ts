import { Prisma } from "../generated/prisma/client";

import { prisma } from "./db";

/**
 * Quiz data for the lobby and the Quiz Overview page. Plain module: no Next.js
 * imports. Closure and expiry decisions all come from the database clock
 * (SPEC D4, D8). No question text, option text or `isCorrect` is selected.
 */

export type AttemptState = "none" | "in_progress" | "submitted" | "expired";

export type QuizSummary = {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  timeLimitSeconds: number;
  questionCount: number;
  closesAt: Date;
  isClosed: boolean;
  attemptState: AttemptState;
  score: number | null;
};

export type QuizActionContext = "lobby" | "overview";

export type QuizActionResult = {
  primary: {
    label: string;
    href: string | null;
    disabled: boolean;
  } | null;
  notice: string | null;
};

type QuizRow = {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  timeLimitSeconds: number;
  questionCount: number;
  closesAt: Date;
  isClosed: boolean;
  attemptState: string;
  score: number | null;
};

const QUIZ_COLUMNS = Prisma.sql`
    "Quiz"."id"               AS "id",
    "Quiz"."slug"             AS "slug",
    "Quiz"."title"            AS "title",
    "Quiz"."description"      AS "description",
    "Quiz"."category"         AS "category",
    "Quiz"."timeLimitSeconds" AS "timeLimitSeconds",
    "Quiz"."closesAt"         AS "closesAt",
    (SELECT count(*)::int FROM "Question" WHERE "Question"."quizId" = "Quiz"."id") AS "questionCount",
    (now() >= "Quiz"."closesAt") AS "isClosed",
    CASE
      WHEN "Attempt"."id" IS NULL THEN 'none'
      WHEN "Attempt"."submittedAt" IS NOT NULL THEN 'submitted'
      WHEN now() > "Attempt"."deadlineAt" THEN 'expired'
      ELSE 'in_progress'
    END AS "attemptState",
    CASE WHEN "Attempt"."submittedAt" IS NOT NULL THEN "Attempt"."score" ELSE NULL END AS "score"
`;

/**
 * Parameterised join: `userId` is a bound value, never concatenated.
 *
 * When `userId` is null, `"Attempt"."userId" = NULL` is never true, so no
 * attempt rows join at all — a signed-out visitor sees each quiz exactly once
 * with no attempt state, and no other user's attempt can leak in.
 */
function attemptJoin(userId: string | null) {
  return Prisma.sql`
    LEFT JOIN "Attempt"
      ON "Attempt"."quizId" = "Quiz"."id"
     AND "Attempt"."userId" = ${userId}::text
  `;
}

/** Guards the SQL CASE output rather than trusting it blindly. */
function toAttemptState(value: string): AttemptState {
  switch (value) {
    case "none":
    case "in_progress":
    case "submitted":
    case "expired":
      return value;
    default:
      throw new Error("Unexpected attempt state returned by the database.");
  }
}

function mapSummary(row: QuizRow): QuizSummary {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    category: row.category,
    timeLimitSeconds: row.timeLimitSeconds,
    questionCount: row.questionCount,
    closesAt: row.closesAt,
    isClosed: row.isClosed,
    attemptState: toAttemptState(row.attemptState),
    score: row.score,
  };
}

/**
 * Every quiz with its question count, closure flag and the signed-in user's
 * attempt state. `userId` is null for signed-out visitors, in which case no
 * attempt can join and every quiz reads as "none".
 *
 * Ordering: the schema has no display-order column, so quizzes are ordered by
 * longest time limit first, then title. That puts Web Development Fundamentals
 * (15 min) before General Knowledge Challenge (12 min).
 */
export async function listQuizzes(userId: string | null): Promise<QuizSummary[]> {
  const rows = await prisma.$queryRaw<QuizRow[]>`
    SELECT ${QUIZ_COLUMNS}
    FROM "Quiz" ${attemptJoin(userId)}
    ORDER BY "Quiz"."timeLimitSeconds" DESC, "Quiz"."title" ASC
  `;

  return rows.map(mapSummary);
}

/** One quiz by slug, or null when it does not exist. */
export async function getQuizBySlug(
  slug: string,
  userId: string | null,
): Promise<QuizSummary | null> {
  const rows = await prisma.$queryRaw<QuizRow[]>`
    SELECT ${QUIZ_COLUMNS}
    FROM "Quiz" ${attemptJoin(userId)}
    WHERE "Quiz"."slug" = ${slug}
    LIMIT 1
  `;

  return rows.length > 0 ? mapSummary(rows[0]) : null;
}

/** 900 -> "15 min", 750 -> "12:30". Whole minutes keep the shorter label. */
export function formatTimeLimit(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const remainder = total % 60;

  if (remainder === 0) {
    return `${minutes} min`;
  }

  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

/** Pure decision table for the lobby card button and the overview CTA/notice. */
export function getQuizActions(quiz: QuizSummary, context: QuizActionContext): QuizActionResult {
  const overviewHref = `/quizzes/${quiz.slug}`;

  if (context === "overview") {
    // attemptState decides first: a closed quiz refuses only NEW attempts
    // (SPEC D8), while an attempt already in progress may continue until its
    // own deadline (SPEC D4, D6) and a submitted attempt keeps its result.
    switch (quiz.attemptState) {
      case "none":
        if (quiz.isClosed) {
          return {
            primary: null,
            notice: "This quiz has closed and is no longer accepting attempts.",
          };
        }
        return {
          primary: { label: "Start Quiz", href: `${overviewHref}/attempt`, disabled: false },
          notice: null,
        };
      case "in_progress":
        return {
          primary: { label: "Resume Quiz", href: `${overviewHref}/attempt`, disabled: false },
          notice: null,
        };
      case "submitted":
        return {
          primary: { label: "View Result", href: `${overviewHref}/result`, disabled: false },
          notice: null,
        };
      case "expired":
        return {
          primary: null,
          notice: "Your attempt has ended. The deadline passed before a submission was accepted.",
        };
    }
  }

  // Lobby card: no attempt on a closed quiz reads as closed and cannot be started.
  if (quiz.attemptState === "none" && quiz.isClosed) {
    return { primary: { label: "Quiz Closed", href: null, disabled: true }, notice: null };
  }

  switch (quiz.attemptState) {
    case "none":
      return {
        primary: { label: "Start Quiz", href: overviewHref, disabled: false },
        notice: null,
      };
    case "in_progress":
      return {
        primary: { label: "Resume Quiz", href: `${overviewHref}/attempt`, disabled: false },
        notice: null,
      };
    case "submitted":
      return {
        primary: { label: "View Result", href: `${overviewHref}/result`, disabled: false },
        notice: null,
      };
    case "expired":
      return {
        primary: { label: "View Details", href: overviewHref, disabled: false },
        notice: null,
      };
  }
}

import { randomUUID } from "node:crypto";

import { Prisma, type PrismaClient } from "../../src/generated/prisma/client";

/**
 * Fixture registry for the TEST database.
 *
 * Every database test file creates its own registry, so each file cleans up
 * exactly the rows it created and nothing else. Parent IDs are registered
 * immediately after creation and child IDs immediately after each successful
 * insert, so a partially created fixture can still be cleaned up.
 *
 * Cleanup never truncates or resets the database. Every delete carries an
 * explicit ID-restricted `where`, and discovery is bounded by the registered
 * user and quiz IDs.
 *
 * Never print a fixture ID, email or slug in test output.
 */

type QuizFixture = {
  readonly quizId: string;
  readonly questionIds: string[];
  readonly optionIds: string[];
};

export type CreatedQuestion = {
  readonly questionId: string;
  readonly correctOptionId: string;
  readonly wrongOptionId: string;
};

export type CreatedQuiz = {
  readonly quizId: string;
  readonly slug: string;
  readonly timeLimitSeconds: number;
  readonly passPercentage: number | null;
  readonly questions: readonly CreatedQuestion[];
};

export type FixtureRegistry = {
  createUser(): Promise<{ readonly userId: string }>;
  createQuiz(options?: {
    questionCount?: number;
    timeLimitSeconds?: number;
    closesInDays?: number;
    passPercentage?: number | null;
  }): Promise<CreatedQuiz>;
  registerAttempt(attemptId: string): void;
  expireAttempt(attemptId: string): Promise<void>;
  closeQuiz(quizId: string): Promise<void>;
  /** Make an attempt look like a legacy attempt: no recorded snapshots. */
  clearAttemptSnapshots(attemptId: string): Promise<void>;
  /** Set either or both snapshots directly, for the historical-state tests. */
  setAttemptSnapshot(
    attemptId: string,
    snapshot: { totalQuestions?: number | null; passPercentage?: number | null },
  ): Promise<void>;
  cleanup(): Promise<void>;
};

const PLACEHOLDER_PASSWORD_HASH = "$2b$10$fixture.placeholder.hash.not.a.real.password";
const FIXTURE_EMAIL_DOMAIN = "examarena.test";
const OPTIONS_PER_QUESTION = 4;

const EXPIRED_ROWS_MISMATCH =
  "Fixture setup failed: expiring the attempt did not affect exactly one row.";
const CLOSED_ROWS_MISMATCH = "Fixture setup failed: closing the quiz did not affect exactly one row.";
const SNAPSHOT_ROWS_MISMATCH =
  "Fixture setup failed: changing the attempt snapshots did not affect exactly one row.";

function uniqueSuffix(): string {
  return randomUUID().replaceAll("-", "").slice(0, 16);
}

function unique<T>(values: readonly T[]): T[] {
  return [...new Set(values)];
}

/** Prisma code for a lost or server-closed connection (P1017). */
const CONNECTION_CLOSED_CODE = "P1017";
/** How long to wait before the single retry of a dropped-connection cleanup. */
const CLEANUP_RETRY_DELAY_MS = 1000;

/**
 * True when an error means the connection was dropped mid-cleanup: the message
 * says the server closed the connection, or Prisma reports P1017. Anything else
 * is a real failure and is never retried.
 */
function isDroppedConnection(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === CONNECTION_CLOSED_CODE) {
      return true;
    }
  }

  const message = error instanceof Error ? error.message : "";
  return message.toLowerCase().includes("closed the connection");
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}


export function createFixtureRegistry(prisma: PrismaClient): FixtureRegistry {
  const userIds: string[] = [];
  const quizzes: QuizFixture[] = [];
  const attemptIds: string[] = [];

  async function createUser(): Promise<{ readonly userId: string }> {
    const suffix = uniqueSuffix();
    const user = await prisma.user.create({
      data: {
        email: `fixture-${suffix}@${FIXTURE_EMAIL_DOMAIN}`,
        passwordHash: PLACEHOLDER_PASSWORD_HASH,
        fullName: `Fixture Student ${suffix}`,
        displayName: "Fixture S.",
      },
      select: { id: true },
    });

    userIds.push(user.id);

    return { userId: user.id };
  }

  async function createQuiz(options?: {
    questionCount?: number;
    timeLimitSeconds?: number;
    closesInDays?: number;
    passPercentage?: number | null;
  }): Promise<CreatedQuiz> {
    const questionCount = options?.questionCount ?? 3;
    const timeLimitSeconds = options?.timeLimitSeconds ?? 900;
    const closesInDays = options?.closesInDays ?? 1;
    // Default null: existing tests keep exercising the "no pass mark" path.
    const passPercentage = options?.passPercentage ?? null;
    const suffix = uniqueSuffix();

    const quiz = await prisma.quiz.create({
      data: {
        slug: `fixture-quiz-${suffix}`,
        title: `Fixture Quiz ${suffix}`,
        description: "Fixture quiz created by the test suite.",
        category: "Fixture",
        timeLimitSeconds,
        passPercentage,
        closesAt: new Date(Date.now() + closesInDays * 24 * 60 * 60 * 1000),
      },
      select: { id: true, slug: true, timeLimitSeconds: true, passPercentage: true },
    });

    const fixture: QuizFixture = { quizId: quiz.id, questionIds: [], optionIds: [] };
    quizzes.push(fixture);

    const questions: CreatedQuestion[] = [];

    for (let index = 0; index < questionCount; index += 1) {
      const question = await prisma.question.create({
        data: {
          quizId: quiz.id,
          position: index + 1,
          text: `Fixture question ${index + 1} of ${questionCount}.`,
        },
        select: { id: true },
      });
      fixture.questionIds.push(question.id);

      const optionIds: string[] = [];
      for (let optionIndex = 0; optionIndex < OPTIONS_PER_QUESTION; optionIndex += 1) {
        const option = await prisma.option.create({
          data: {
            questionId: question.id,
            position: optionIndex + 1,
            text: `Fixture option ${optionIndex + 1} for question ${index + 1}.`,
            isCorrect: optionIndex === 0,
          },
          select: { id: true },
        });
        optionIds.push(option.id);
        fixture.optionIds.push(option.id);
      }

      const correctOptionId = optionIds[0];
      const wrongOptionId = optionIds[1];
      questions.push({ questionId: question.id, correctOptionId, wrongOptionId });
    }

    return {
      quizId: quiz.id,
      slug: quiz.slug,
      timeLimitSeconds: quiz.timeLimitSeconds,
      passPercentage: quiz.passPercentage,
      questions,
    };
  }

  function registerAttempt(attemptId: string): void {
    attemptIds.push(attemptId);
  }

  async function expireAttempt(attemptId: string): Promise<void> {
    const affected = await prisma.$executeRaw`
      UPDATE "Attempt"
      SET "deadlineAt" = clock_timestamp() - interval '1 second'
      WHERE "id" = ${attemptId}
    `;

    if (affected !== 1) {
      throw new Error(EXPIRED_ROWS_MISMATCH);
    }
  }

  async function closeQuiz(quizId: string): Promise<void> {
    const affected = await prisma.$executeRaw`
      UPDATE "Quiz"
      SET "closesAt" = clock_timestamp() - interval '1 minute'
      WHERE "id" = ${quizId}
    `;

    if (affected !== 1) {
      throw new Error(CLOSED_ROWS_MISMATCH);
    }
  }

  /**
   * Make an attempt look like a legacy attempt: both snapshots are cleared, so
   * its historical denominator and pass mark are unknown. Nothing else changes.
   */
  async function clearAttemptSnapshots(attemptId: string): Promise<void> {
    const affected = await prisma.$executeRaw`
      UPDATE "Attempt"
      SET "totalQuestions" = NULL,
          "passPercentage" = NULL
      WHERE "id" = ${attemptId}
    `;

    if (affected !== 1) {
      throw new Error(SNAPSHOT_ROWS_MISMATCH);
    }
  }

  /**
   * Set either or both snapshots on an attempt, for the historical-state tests.
   * Only the keys supplied are written, so a test can produce `not_set` by
   * clearing the pass mark alone.
   */
  async function setAttemptSnapshot(
    attemptId: string,
    snapshot: { totalQuestions?: number | null; passPercentage?: number | null },
  ): Promise<void> {
    const hasTotal = snapshot.totalQuestions !== undefined;
    const hasPass = snapshot.passPercentage !== undefined;

    const total = hasTotal ? snapshot.totalQuestions ?? null : null;
    const pass = hasPass ? snapshot.passPercentage ?? null : null;

    const affected = await prisma.$executeRaw`
      UPDATE "Attempt"
      SET "totalQuestions" = CASE WHEN ${hasTotal} THEN ${total}::int ELSE "totalQuestions" END,
          "passPercentage" = CASE WHEN ${hasPass} THEN ${pass}::int ELSE "passPercentage" END
      WHERE "id" = ${attemptId}
    `;

    if (affected !== 1) {
      throw new Error(SNAPSHOT_ROWS_MISMATCH);
    }
  }

  /**
   * One id-scoped cleanup pass. Never truncates or resets. Unchanged logic: every
   * delete is restricted to ids discovered from the registered users and quizzes.
   */
  async function cleanupOnce(): Promise<void> {
    const registeredQuizIds = quizzes.map((quiz) => quiz.quizId);

    if (userIds.length === 0 && registeredQuizIds.length === 0) {
      return;
    }

    // Discover every attempt tied to a registered user or quiz, including
    // attempts created by startAttempt that no test recorded.
    const attempts = await prisma.attempt.findMany({
      where: {
        OR: [
          ...(userIds.length > 0 ? [{ userId: { in: userIds } }] : []),
          ...(registeredQuizIds.length > 0 ? [{ quizId: { in: registeredQuizIds } }] : []),
        ],
      },
      select: { id: true },
    });
    const discoveredAttemptIds = unique([...attempts.map((row) => row.id), ...attemptIds]);

    // Discover questions and options from registered quizzes so a partially
    // created fixture is cleaned even when a child ID was never recorded.
    const questions =
      registeredQuizIds.length > 0
        ? await prisma.question.findMany({
            where: { quizId: { in: registeredQuizIds } },
            select: { id: true },
          })
        : [];
    const discoveredQuestionIds = unique([
      ...questions.map((row) => row.id),
      ...quizzes.flatMap((quiz) => quiz.questionIds),
    ]);

    const options =
      discoveredQuestionIds.length > 0
        ? await prisma.option.findMany({
            where: { questionId: { in: discoveredQuestionIds } },
            select: { id: true },
          })
        : [];
    const discoveredOptionIds = unique([
      ...options.map((row) => row.id),
      ...quizzes.flatMap((quiz) => quiz.optionIds),
    ]);

    // Foreign-key order: AttemptAnswer references Attempt, Question and Option.
    if (
      discoveredAttemptIds.length > 0 ||
      discoveredQuestionIds.length > 0 ||
      discoveredOptionIds.length > 0
    ) {
      await prisma.attemptAnswer.deleteMany({
        where: {
          OR: [
            ...(discoveredAttemptIds.length > 0
              ? [{ attemptId: { in: discoveredAttemptIds } }]
              : []),
            ...(discoveredQuestionIds.length > 0
              ? [{ questionId: { in: discoveredQuestionIds } }]
              : []),
            ...(discoveredOptionIds.length > 0
              ? [{ optionId: { in: discoveredOptionIds } }]
              : []),
          ],
        },
      });
    }

    if (discoveredAttemptIds.length > 0) {
      await prisma.attempt.deleteMany({ where: { id: { in: discoveredAttemptIds } } });
    }

    if (discoveredOptionIds.length > 0) {
      await prisma.option.deleteMany({ where: { id: { in: discoveredOptionIds } } });
    }

    if (discoveredQuestionIds.length > 0) {
      await prisma.question.deleteMany({ where: { id: { in: discoveredQuestionIds } } });
    }

    if (registeredQuizIds.length > 0) {
      await prisma.quiz.deleteMany({ where: { id: { in: registeredQuizIds } } });
    }

    if (userIds.length > 0) {
      await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
  }

  /**
   * Cleanup with one retry after a dropped connection. The database is remote, so
   * the server can close the socket mid-cleanup; the whole id-scoped pass is then
   * safe to run again. Any other error fails immediately, and a second dropped
   * connection is reported as-is.
   */
  async function cleanup(): Promise<void> {
    try {
      await cleanupOnce();
    } catch (error) {
      if (!isDroppedConnection(error)) {
        throw error;
      }

      await delay(CLEANUP_RETRY_DELAY_MS);
      await cleanupOnce();
    }
  }

  return {
    createUser,
    createQuiz,
    registerAttempt,
    expireAttempt,
    closeQuiz,
    clearAttemptSnapshots,
    setAttemptSnapshot,
    cleanup,
  };
}

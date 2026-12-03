import { afterAll, expect, test } from "vitest";

import { startAttempt } from "../src/server/attempts";
import { prisma } from "../src/server/db";
import { getAttemptResult, listMyResults } from "../src/server/results";
import { submitAttempt } from "../src/server/submissions";

import { createFixtureRegistry } from "./helpers/fixtures";

/**
 * Result data against the TEST database.
 *
 * The result is always read from the database after a real submission, so the
 * score and share token are the ones the server stored, never a client value.
 */

const registry = createFixtureRegistry(prisma);

afterAll(async () => {
  try {
    await registry.cleanup();
  } finally {
    await prisma.$disconnect();
  }
});

type StartedQuiz = {
  readonly userId: string;
  readonly quizId: string;
  readonly slug: string;
  readonly attemptId: string;
  readonly questions: readonly {
    readonly questionId: string;
    readonly correctOptionId: string;
    readonly wrongOptionId: string;
  }[];
};

async function startFixtureAttempt(questionCount = 3): Promise<StartedQuiz> {
  const user = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount });

  const started = await startAttempt(user.userId, quiz.slug);
  expect(started.status).toBe("started");
  if (started.status !== "started") {
    throw new Error("Fixture attempt could not be started.");
  }
  registry.registerAttempt(started.attemptId);

  return {
    userId: user.userId,
    quizId: quiz.quizId,
    slug: quiz.slug,
    attemptId: started.attemptId,
    questions: quiz.questions,
  };
}

/** Submit two right and one wrong answer: score 2 of 3. */
async function submitFixtureAttempt(fixture: StartedQuiz) {
  const [q1, q2, q3] = fixture.questions;

  const result = await submitAttempt(fixture.userId, fixture.slug, [
    { questionId: q1.questionId, optionId: q1.correctOptionId },
    { questionId: q2.questionId, optionId: q2.correctOptionId },
    { questionId: q3.questionId, optionId: q3.wrongOptionId },
  ]);

  expect(result.status).toBe("submitted");
  if (result.status !== "submitted") {
    throw new Error("Fixture submission was not accepted.");
  }

  return result;
}

/** Keys containing "correct" anywhere in a nested result. */
function findCorrectnessKeys(value: unknown, path = ""): string[] {
  if (value === null || typeof value !== "object") {
    return [];
  }

  if (Array.isArray(value)) {
    return value.flatMap((entry, index) => findCorrectnessKeys(entry, `${path}[${index}]`));
  }

  return Object.entries(value).flatMap(([key, entry]) => {
    const here = path.length === 0 ? key : `${path}.${key}`;
    const own = key.toLowerCase().includes("correct") ? [here] : [];
    return [...own, ...findCorrectnessKeys(entry, here)];
  });
}

test("getAttemptResult returns null for an in-progress, missing or foreign attempt", async () => {
  const fixture = await startFixtureAttempt(3);

  // In progress: no accepted submission yet.
  expect(await getAttemptResult(fixture.userId, fixture.slug)).toBeNull();

  // A user with no attempt at all on this quiz.
  const stranger = await registry.createUser();
  expect(await getAttemptResult(stranger.userId, fixture.slug)).toBeNull();

  // Another user's submitted attempt is never visible to this user.
  await submitFixtureAttempt(fixture);
  expect(await getAttemptResult(stranger.userId, fixture.slug)).toBeNull();

  // The owner still sees it.
  expect(await getAttemptResult(fixture.userId, fixture.slug)).not.toBeNull();
});

test("getAttemptResult returns the stored result, the SQL duration and the closure flag", async () => {
  const fixture = await startFixtureAttempt(3);
  const submitted = await submitFixtureAttempt(fixture);

  const result = await getAttemptResult(fixture.userId, fixture.slug);
  expect(result).not.toBeNull();
  if (result === null) {
    return;
  }

  expect(result.attemptId).toBe(fixture.attemptId);
  expect(result.slug).toBe(fixture.slug);
  expect(result.score).toBe(submitted.score);
  expect(result.total).toBe(3);
  expect(result.shareToken).toBe(submitted.shareToken);
  expect(result.submittedAt).toBeInstanceOf(Date);
  expect(result.isClosed).toBe(false);

  // The duration must equal the SQL difference of submittedAt - startedAt.
  const rows = await prisma.$queryRaw<{ durationSeconds: number }[]>`
    SELECT EXTRACT(EPOCH FROM ("submittedAt" - "startedAt"))::int AS "durationSeconds"
    FROM "Attempt"
    WHERE "id" = ${fixture.attemptId}
  `;
  expect(rows).toHaveLength(1);
  expect(result.durationSeconds).toBe(rows[0].durationSeconds);
  expect(result.durationSeconds).toBeGreaterThanOrEqual(0);

  // answeredCount must equal the number of stored answer rows, counted in SQL.
  const answerRows = await prisma.$queryRaw<{ answeredCount: number }[]>`
    SELECT count(*)::int AS "answeredCount"
    FROM "AttemptAnswer"
    WHERE "attemptId" = ${fixture.attemptId}
  `;
  expect(answerRows).toHaveLength(1);
  expect(result.answeredCount).toBe(answerRows[0].answeredCount);
  expect(result.answeredCount).toBe(3);

  // Closing the quiz flips isClosed, decided by the database clock.
  await registry.closeQuiz(fixture.quizId);
  const afterClose = await getAttemptResult(fixture.userId, fixture.slug);
  expect(afterClose?.isClosed).toBe(true);
});

test("no result object exposes correctness information", async () => {
  const fixture = await startFixtureAttempt(3);
  await submitFixtureAttempt(fixture);

  const result = await getAttemptResult(fixture.userId, fixture.slug);
  const list = await listMyResults(fixture.userId);

  expect(findCorrectnessKeys(result)).toEqual([]);
  expect(findCorrectnessKeys(list)).toEqual([]);
});

test("listMyResults returns only this user's submitted attempts, newest first", async () => {
  const user = await registry.createUser();

  // Nothing submitted yet: the list is empty.
  expect(await listMyResults(user.userId)).toEqual([]);

  // A submitted quiz.
  const firstQuiz = await registry.createQuiz({ questionCount: 2 });
  const firstStart = await startAttempt(user.userId, firstQuiz.slug);
  expect(firstStart.status).toBe("started");
  if (firstStart.status !== "started") {
    return;
  }
  registry.registerAttempt(firstStart.attemptId);
  const firstSubmit = await submitAttempt(user.userId, firstQuiz.slug, [
    {
      questionId: firstQuiz.questions[0].questionId,
      optionId: firstQuiz.questions[0].correctOptionId,
    },
  ]);
  expect(firstSubmit.status).toBe("submitted");

  // In progress: must never appear.
  const inProgressQuiz = await registry.createQuiz({ questionCount: 2 });
  const inProgress = await startAttempt(user.userId, inProgressQuiz.slug);
  expect(inProgress.status).toBe("started");
  if (inProgress.status === "started") {
    registry.registerAttempt(inProgress.attemptId);
  }

  // Expired without a submission: must never appear.
  const expiredQuiz = await registry.createQuiz({ questionCount: 2 });
  const expired = await startAttempt(user.userId, expiredQuiz.slug);
  expect(expired.status).toBe("started");
  if (expired.status === "started") {
    registry.registerAttempt(expired.attemptId);
    await registry.expireAttempt(expired.attemptId);
  }

  // A second submitted quiz, submitted later, so it must come first.
  const secondQuiz = await registry.createQuiz({ questionCount: 2 });
  const secondStart = await startAttempt(user.userId, secondQuiz.slug);
  expect(secondStart.status).toBe("started");
  if (secondStart.status !== "started") {
    return;
  }
  registry.registerAttempt(secondStart.attemptId);
  const secondSubmit = await submitAttempt(user.userId, secondQuiz.slug, []);
  expect(secondSubmit.status).toBe("submitted");

  // Another user's submitted attempt must not leak into this list.
  const other = await startFixtureAttempt(3);
  await submitFixtureAttempt(other);

  const results = await listMyResults(user.userId);

  expect(results.map((entry) => entry.slug)).toEqual([secondQuiz.slug, firstQuiz.slug]);
  expect(results[0].score).toBe(0);
  expect(results[0].total).toBe(2);
  expect(results[1].score).toBe(1);
  expect(results[1].submittedAt.getTime()).toBeLessThanOrEqual(results[0].submittedAt.getTime());

  // A user with no submissions still gets an empty list.
  const newcomer = await registry.createUser();
  expect(await listMyResults(newcomer.userId)).toEqual([]);
});


test("an empty submission gives answeredCount 0", async () => {
  const user = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount: 3 });

  const started = await startAttempt(user.userId, quiz.slug);
  expect(started.status).toBe("started");
  if (started.status !== "started") {
    return;
  }
  registry.registerAttempt(started.attemptId);

  // No answers at all: accepted, scores 0, and stores no answer rows.
  const submitted = await submitAttempt(user.userId, quiz.slug, []);
  expect(submitted.status).toBe("submitted");

  const rows = await prisma.$queryRaw<{ answeredCount: number }[]>`
    SELECT count(*)::int AS "answeredCount"
    FROM "AttemptAnswer"
    WHERE "attemptId" = ${started.attemptId}
  `;
  expect(rows[0].answeredCount).toBe(0);

  const result = await getAttemptResult(user.userId, quiz.slug);
  expect(result).not.toBeNull();
  if (result === null) {
    return;
  }

  expect(result.answeredCount).toBe(0);
  expect(result.score).toBe(0);
  expect(result.total).toBe(3);
});
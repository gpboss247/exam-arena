import { afterAll, expect, test } from "vitest";

import { startAttempt } from "../src/server/attempts";
import { prisma } from "../src/server/db";
import { evaluateResult, getAttemptResult, listMyResults } from "../src/server/results";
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

/** A started attempt on a fixture quiz with the given pass mark. */
async function startWithPassMark(questionCount: number, passPercentage: number | null) {
  const user = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount, passPercentage });

  const started = await startAttempt(user.userId, quiz.slug);
  expect(started.status).toBe("started");
  if (started.status !== "started") {
    throw new Error("Fixture attempt could not be started.");
  }
  registry.registerAttempt(started.attemptId);

  return { userId: user.userId, quiz, attemptId: started.attemptId };
}

test("a 15-question quiz with a 60% pass mark: 9 correct passes and 8 correct fails", async () => {
  // 9 correct.
  const passing = await startWithPassMark(15, 60);
  const passingAnswers = passing.quiz.questions.slice(0, 9).map((question) => ({
    questionId: question.questionId,
    optionId: question.correctOptionId,
  }));
  expect((await submitAttempt(passing.userId, passing.quiz.slug, passingAnswers)).status).toBe(
    "submitted",
  );

  const passingResult = await getAttemptResult(passing.userId, passing.quiz.slug);
  expect(passingResult).not.toBeNull();
  if (passingResult === null) {
    return;
  }
  expect(passingResult.score).toBe(9);
  expect(passingResult.total).toBe(15);
  expect(passingResult.passPercentage).toBe(60);
  const passingEvaluation = evaluateResult({
    score: passingResult.score,
    totalQuestions: passingResult.total,
    passPercentage: passingResult.passPercentage,
    answeredCount: passingResult.answeredCount,
  });
  expect(passingEvaluation.passFail).toBe("passed");
  expect(passingEvaluation.percentage).toBe(60);

  // 8 correct.
  const failing = await startWithPassMark(15, 60);
  const failingAnswers = failing.quiz.questions.slice(0, 8).map((question) => ({
    questionId: question.questionId,
    optionId: question.correctOptionId,
  }));
  expect((await submitAttempt(failing.userId, failing.quiz.slug, failingAnswers)).status).toBe(
    "submitted",
  );

  const failingResult = await getAttemptResult(failing.userId, failing.quiz.slug);
  expect(failingResult).not.toBeNull();
  if (failingResult === null) {
    return;
  }
  expect(failingResult.score).toBe(8);
  const failingEvaluation = evaluateResult({
    score: failingResult.score,
    totalQuestions: failingResult.total,
    passPercentage: failingResult.passPercentage,
    answeredCount: failingResult.answeredCount,
  });
  expect(failingEvaluation.passFail).toBe("failed");
  expect(failingEvaluation.percentage).toBe(53);
});

test("both snapshots are written at attempt creation and a later quiz change does not alter them", async () => {
  const user = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount: 3, passPercentage: 60 });

  const started = await startAttempt(user.userId, quiz.slug);
  expect(started.status).toBe("started");
  if (started.status !== "started") {
    return;
  }
  registry.registerAttempt(started.attemptId);

  // The snapshots exist the moment the attempt exists, before any submission.
  const created = await prisma.attempt.findUniqueOrThrow({
    where: { id: started.attemptId },
    select: { totalQuestions: true, passPercentage: true, submittedAt: true },
  });
  expect(created.submittedAt).toBeNull();
  expect(created.totalQuestions).toBe(3);
  expect(created.passPercentage).toBe(60);

  // Change the quiz afterwards: the pass mark rises to 70% and a question is
  // added. The attempt keeps the 60% snapshot it was created with.
  await prisma.quiz.update({
    where: { id: quiz.quizId },
    data: { passPercentage: 70 },
  });
  await prisma.question.create({
    data: { quizId: quiz.quizId, position: 4, text: "A question added after the attempt." },
  });

  // Submit two right and one wrong: score 2 of 3.
  const [q1, q2, q3] = quiz.questions;
  const submitted = await submitAttempt(user.userId, quiz.slug, [
    { questionId: q1.questionId, optionId: q1.correctOptionId },
    { questionId: q2.questionId, optionId: q2.correctOptionId },
    { questionId: q3.questionId, optionId: q3.wrongOptionId },
  ]);
  expect(submitted.status).toBe("submitted");

  const result = await getAttemptResult(user.userId, quiz.slug);
  expect(result).not.toBeNull();
  if (result === null) {
    return;
  }

  // The stored attempt keeps the snapshots it was created with: 2 of 3 is 66%
  // and passes against the recorded 60%, even though the quiz now requires 70%.
  expect(result.total).toBe(3);
  expect(result.passPercentage).toBe(60);
  const evaluation = evaluateResult({
    score: result.score,
    totalQuestions: result.total,
    passPercentage: result.passPercentage,
    answeredCount: result.answeredCount,
  });
  expect(evaluation.passFail).toBe("passed");
  expect(evaluation.percentage).toBe(66);
});

test("not_set: a recorded total with no pass mark reports not_set, never passed or failed", async () => {
  const fixture = await startWithPassMark(3, 60);

  const [q1, q2, q3] = fixture.quiz.questions;
  expect(
    (
      await submitAttempt(fixture.userId, fixture.quiz.slug, [
        { questionId: q1.questionId, optionId: q1.correctOptionId },
        { questionId: q2.questionId, optionId: q2.correctOptionId },
        { questionId: q3.questionId, optionId: q3.correctOptionId },
      ])
    ).status,
  ).toBe("submitted");

  // Clear the pass mark only: the denominator stays recorded.
  await registry.setAttemptSnapshot(fixture.attemptId, { passPercentage: null });

  const result = await getAttemptResult(fixture.userId, fixture.quiz.slug);
  expect(result).not.toBeNull();
  if (result === null) {
    return;
  }

  expect(result.total).toBe(3);
  expect(result.passPercentage).toBeNull();
  const evaluation = evaluateResult({
    score: result.score,
    totalQuestions: result.total,
    passPercentage: result.passPercentage,
    answeredCount: result.answeredCount,
  });
  expect(evaluation.passFail).toBe("not_set");
  expect(evaluation.percentage).toBe(100);
  expect(evaluation.unansweredCount).toBe(0);
});

test("not_recorded: a legacy attempt has no total, no percentage, no unanswered count and no pass/fail", async () => {
  const fixture = await startWithPassMark(3, 60);
  const [q1, q2, q3] = fixture.quiz.questions;
  expect(
    (
      await submitAttempt(fixture.userId, fixture.quiz.slug, [
        { questionId: q1.questionId, optionId: q1.correctOptionId },
        { questionId: q2.questionId, optionId: q2.correctOptionId },
        { questionId: q3.questionId, optionId: q3.wrongOptionId },
      ])
    ).status,
  ).toBe("submitted");

  await registry.clearAttemptSnapshots(fixture.attemptId);

  const result = await getAttemptResult(fixture.userId, fixture.quiz.slug);
  expect(result).not.toBeNull();
  if (result === null) {
    return;
  }

  expect(result.total).toBeNull();
  expect(result.passPercentage).toBeNull();
  expect(result.score).toBe(2);
  expect(result.answeredCount).toBe(3);

  const evaluation = evaluateResult({
    score: result.score,
    totalQuestions: result.total,
    passPercentage: result.passPercentage,
    answeredCount: result.answeredCount,
  });
  expect(evaluation.passFail).toBe("not_recorded");
  expect(evaluation.percentage).toBeNull();
  expect(evaluation.unansweredCount).toBeNull();
  expect(evaluation.incorrectCount).toBe(1);

  // The same attempt in My Results keeps a null total.
  const list = await listMyResults(fixture.userId);
  const entry = list.find((row) => row.slug === fixture.quiz.slug);
  expect(entry).toBeDefined();
  expect(entry?.total).toBeNull();
});

test("unanswered questions are counted as unanswered, never as incorrect", async () => {
  const fixture = await startWithPassMark(3, 60);
  const [q1] = fixture.quiz.questions;

  // Only question 1 is answered, and it is correct.
  expect(
    (
      await submitAttempt(fixture.userId, fixture.quiz.slug, [
        { questionId: q1.questionId, optionId: q1.correctOptionId },
      ])
    ).status,
  ).toBe("submitted");

  const result = await getAttemptResult(fixture.userId, fixture.quiz.slug);
  expect(result).not.toBeNull();
  if (result === null) {
    return;
  }

  const evaluation = evaluateResult({
    score: result.score,
    totalQuestions: result.total,
    passPercentage: result.passPercentage,
    answeredCount: result.answeredCount,
  });
  expect(result.score).toBe(1);
  expect(result.answeredCount).toBe(1);
  expect(evaluation.incorrectCount).toBe(0);
  expect(evaluation.unansweredCount).toBe(2);
  expect(evaluation.passFail).toBe("failed");
});

test("a zero-question attempt produces no percentage and no pass/fail, and keeps its score", async () => {
  const fixture = await startWithPassMark(0, 60);

  const submitted = await submitAttempt(fixture.userId, fixture.quiz.slug, []);
  expect(submitted.status).toBe("submitted");

  const result = await getAttemptResult(fixture.userId, fixture.quiz.slug);
  expect(result).not.toBeNull();
  if (result === null) {
    return;
  }

  expect(result.total).toBe(0);
  expect(result.score).toBe(0);
  expect(result.passPercentage).toBe(60);

  const evaluation = evaluateResult({
    score: result.score,
    totalQuestions: result.total,
    passPercentage: result.passPercentage,
    answeredCount: result.answeredCount,
  });
  expect(evaluation.percentage).toBeNull();
  expect(evaluation.passFail).toBe("not_applicable");
  expect(evaluation.unansweredCount).toBe(0);
});

test("the database rejects pass marks and question totals outside the allowed range", async () => {
  const quiz = await registry.createQuiz({ questionCount: 1, passPercentage: 60 });

  for (const bad of [0, 101, -5]) {
    await expect(
      prisma.quiz.update({ where: { id: quiz.quizId }, data: { passPercentage: bad } }),
    ).rejects.toThrow();
  }

  // NULL stays allowed.
  await prisma.quiz.update({ where: { id: quiz.quizId }, data: { passPercentage: null } });

  const user = await registry.createUser();
  const started = await startAttempt(user.userId, quiz.slug);
  expect(started.status).toBe("started");
  if (started.status !== "started") {
    return;
  }
  registry.registerAttempt(started.attemptId);

  for (const bad of [0, 101, -5]) {
    await expect(
      prisma.attempt.update({ where: { id: started.attemptId }, data: { passPercentage: bad } }),
    ).rejects.toThrow();
  }
  await expect(
    prisma.attempt.update({ where: { id: started.attemptId }, data: { totalQuestions: -1 } }),
  ).rejects.toThrow();
});

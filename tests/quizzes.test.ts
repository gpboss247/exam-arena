import { afterAll, expect, test } from "vitest";

import { startAttempt } from "../src/server/attempts";
import { prisma } from "../src/server/db";
import { listQuizzes } from "../src/server/quizzes";

import { createFixtureRegistry } from "./helpers/fixtures";

/**
 * Quiz list attempt states against the TEST database (SPEC tests 11 and 17).
 */

const registry = createFixtureRegistry(prisma);

afterAll(async () => {
  try {
    await registry.cleanup();
  } finally {
    await prisma.$disconnect();
  }
});

test("a signed-out visitor sees each quiz once with attemptState none, even when attempts exist", async () => {
  const user = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount: 3 });

  // An in-progress attempt and a submitted attempt exist for real users.
  const submittedQuiz = await registry.createQuiz({ questionCount: 2 });
  const started = await startAttempt(user.userId, submittedQuiz.slug);
  expect(started.status).toBe("started");

  const inProgress = await startAttempt(user.userId, quiz.slug);
  expect(inProgress.status).toBe("started");
  if (inProgress.status === "started") {
    registry.registerAttempt(inProgress.attemptId);
    await prisma.attempt.update({
      where: { id: inProgress.attemptId },
      data: { submittedAt: new Date(), score: 1, shareToken: `fixture-share-${inProgress.attemptId}` },
    });
  }

  const anonymous = await listQuizzes(null);

  const quizEntries = anonymous.filter((entry) => entry.id === quiz.quizId);
  const submittedEntries = anonymous.filter((entry) => entry.id === submittedQuiz.quizId);

  expect(quizEntries).toHaveLength(1);
  expect(quizEntries[0].attemptState).toBe("none");
  expect(quizEntries[0].score).toBeNull();

  expect(submittedEntries).toHaveLength(1);
  expect(submittedEntries[0].attemptState).toBe("none");
  expect(submittedEntries[0].score).toBeNull();
});

test("a signed-in user sees in_progress, expired and submitted states with the score", async () => {
  const user = await registry.createUser();

  const inProgressQuiz = await registry.createQuiz({ questionCount: 2 });
  const expiredQuiz = await registry.createQuiz({ questionCount: 2 });
  const submittedQuiz = await registry.createQuiz({ questionCount: 2 });

  const inProgress = await startAttempt(user.userId, inProgressQuiz.slug);
  expect(inProgress.status).toBe("started");
  if (inProgress.status === "started") {
    registry.registerAttempt(inProgress.attemptId);
  }

  const expired = await startAttempt(user.userId, expiredQuiz.slug);
  expect(expired.status).toBe("started");
  if (expired.status === "started") {
    registry.registerAttempt(expired.attemptId);
    await registry.expireAttempt(expired.attemptId);
  }

  const submitted = await startAttempt(user.userId, submittedQuiz.slug);
  expect(submitted.status).toBe("started");
  if (submitted.status === "started") {
    registry.registerAttempt(submitted.attemptId);
    await prisma.attempt.update({
      where: { id: submitted.attemptId },
      data: { submittedAt: new Date(), score: 2, shareToken: `fixture-share-${submitted.attemptId}` },
    });
  }

  const entries = await listQuizzes(user.userId);
  const byId = new Map(entries.map((entry) => [entry.id, entry]));

  expect(byId.get(inProgressQuiz.quizId)?.attemptState).toBe("in_progress");
  expect(byId.get(inProgressQuiz.quizId)?.score).toBeNull();

  expect(byId.get(expiredQuiz.quizId)?.attemptState).toBe("expired");

  expect(byId.get(submittedQuiz.quizId)?.attemptState).toBe("submitted");
  expect(byId.get(submittedQuiz.quizId)?.score).toBe(2);

  for (const quizId of [inProgressQuiz.quizId, expiredQuiz.quizId, submittedQuiz.quizId]) {
    expect(entries.filter((entry) => entry.id === quizId)).toHaveLength(1);
  }
});

import { afterAll, expect, test } from "vitest";

import { startAttempt } from "../src/server/attempts";
import { prisma } from "../src/server/db";

import { createFixtureRegistry } from "./helpers/fixtures";

/**
 * Attempt rules against the TEST database (SPEC D4, D5, D8; tests 13 and 4).
 * Every time decision is made by the database, so assertions compare in
 * PostgreSQL rather than in JavaScript.
 */

const registry = createFixtureRegistry(prisma);

afterAll(async () => {
  try {
    await registry.cleanup();
  } finally {
    await prisma.$disconnect();
  }
});

async function countAttempts(userId: string, quizId: string): Promise<number> {
  return prisma.attempt.count({ where: { userId, quizId } });
}

test("a second start after a submitted attempt is refused and only one row exists", async () => {
  const user = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount: 3 });

  const first = await startAttempt(user.userId, quiz.slug);
  expect(first.status).toBe("started");
  if (first.status !== "started") {
    return;
  }
  registry.registerAttempt(first.attemptId);

  await prisma.attempt.update({
    where: { id: first.attemptId },
    data: { submittedAt: new Date(), score: 0, shareToken: `fixture-share-${first.attemptId}` },
  });

  const second = await startAttempt(user.userId, quiz.slug);
  expect(second.status).toBe("already_used");
  if (second.status === "already_used") {
    expect(second.reason).toBe("submitted");
  }

  expect(await countAttempts(user.userId, quiz.quizId)).toBe(1);
});

test("a second start after the deadline passed is refused and still leaves one row", async () => {
  const user = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount: 3 });

  const first = await startAttempt(user.userId, quiz.slug);
  expect(first.status).toBe("started");
  if (first.status !== "started") {
    return;
  }
  registry.registerAttempt(first.attemptId);

  await registry.expireAttempt(first.attemptId);

  const second = await startAttempt(user.userId, quiz.slug);
  expect(second.status).toBe("already_used");
  if (second.status === "already_used") {
    expect(second.reason).toBe("expired");
  }

  expect(await countAttempts(user.userId, quiz.quizId)).toBe(1);
});

test("five simultaneous starts create exactly one attempt", async () => {
  const user = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount: 3 });

  const results = await Promise.all(
    Array.from({ length: 5 }, () => startAttempt(user.userId, quiz.slug)),
  );

  const startedCount = results.filter((result) => result.status === "started").length;
  const resumedCount = results.filter((result) => result.status === "resumed").length;

  expect(startedCount).toBe(1);
  expect(resumedCount).toBe(4);
  expect(await countAttempts(user.userId, quiz.quizId)).toBe(1);
});

test("deadlineAt minus startedAt equals the quiz time limit, compared in PostgreSQL", async () => {
  const user = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount: 3, timeLimitSeconds: 900 });

  const started = await startAttempt(user.userId, quiz.slug);
  expect(started.status).toBe("started");
  if (started.status !== "started") {
    return;
  }
  registry.registerAttempt(started.attemptId);

  const rows = await prisma.$queryRaw<{ intervalMatches: boolean }[]>`
    SELECT ("Attempt"."deadlineAt" - "Attempt"."startedAt")
           = ("Quiz"."timeLimitSeconds" * interval '1 second') AS "intervalMatches"
    FROM "Attempt"
    JOIN "Quiz" ON "Quiz"."id" = "Attempt"."quizId"
    WHERE "Attempt"."id" = ${started.attemptId}
  `;

  expect(rows).toHaveLength(1);
  expect(rows[0].intervalMatches).toBe(true);
});

test("a closed quiz refuses a new start but resumes an in-progress attempt", async () => {
  const quiz = await registry.createQuiz({ questionCount: 3, closesInDays: 1 });
  const userInProgress = await registry.createUser();
  const userWithoutAttempt = await registry.createUser();

  const started = await startAttempt(userInProgress.userId, quiz.slug);
  expect(started.status).toBe("started");
  if (started.status === "started") {
    registry.registerAttempt(started.attemptId);
  }

  await registry.closeQuiz(quiz.quizId);

  const refused = await startAttempt(userWithoutAttempt.userId, quiz.slug);
  expect(refused.status).toBe("quiz_closed");

  const resumed = await startAttempt(userInProgress.userId, quiz.slug);
  expect(resumed.status).toBe("resumed");
});

test("an unknown slug returns not_found", async () => {
  const user = await registry.createUser();

  const result = await startAttempt(user.userId, "no-such-quiz-slug-for-this-test");
  expect(result.status).toBe("not_found");
});

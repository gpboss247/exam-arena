import { afterAll, expect, test } from "vitest";

import { getExamData, startAttempt } from "../src/server/attempts";
import { prisma } from "../src/server/db";
import { getQuizBySlug, listQuizzes } from "../src/server/quizzes";
import { submitAttempt } from "../src/server/submissions";

import { createFixtureRegistry } from "./helpers/fixtures";

/**
 * Submission, scoring, deadline and integrity rules against the TEST database.
 *
 * The score is always the server's own calculation. Nothing here sends a score,
 * and the tests assert that client-supplied fields cannot influence it.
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

async function readAttempt(attemptId: string) {
  return prisma.attempt.findUniqueOrThrow({
    where: { id: attemptId },
    select: { submittedAt: true, score: true, shareToken: true },
  });
}

async function countAnswers(attemptId: string): Promise<number> {
  return prisma.attemptAnswer.count({ where: { attemptId } });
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

test("a valid submit stores the server-computed score and the answers", async () => {
  const fixture = await startFixtureAttempt(3);
  const [q1, q2, q3] = fixture.questions;

  const result = await submitAttempt(fixture.userId, fixture.slug, [
    { questionId: q1.questionId, optionId: q1.correctOptionId },
    { questionId: q2.questionId, optionId: q2.correctOptionId },
    { questionId: q3.questionId, optionId: q3.wrongOptionId },
  ]);

  expect(result.status).toBe("submitted");
  if (result.status !== "submitted") {
    return;
  }

  expect(result.score).toBe(2);
  expect(result.total).toBe(3);
  expect(result.shareToken.length).toBeGreaterThan(0);

  const stored = await readAttempt(fixture.attemptId);
  expect(stored.score).toBe(2);
  expect(stored.submittedAt).not.toBeNull();
  expect(stored.shareToken).toBe(result.shareToken);
  expect(await countAnswers(fixture.attemptId)).toBe(3);
});

test("client-supplied score fields are stripped and cannot change the score", async () => {
  const fixture = await startFixtureAttempt(3);
  const [q1, q2, q3] = fixture.questions;

  const spoofed = [
    { questionId: q1.questionId, optionId: q1.wrongOptionId, score: 99, isCorrect: true },
    { questionId: q2.questionId, optionId: q2.wrongOptionId, score: 99, isCorrect: true },
    { questionId: q3.questionId, optionId: q3.wrongOptionId, score: 99, isCorrect: true },
  ];

  const result = await submitAttempt(fixture.userId, fixture.slug, spoofed);

  expect(result.status).toBe("submitted");
  if (result.status !== "submitted") {
    return;
  }

  // All three answers are wrong, so the server's answer is 0, not 99.
  expect(result.score).toBe(0);
  expect((await readAttempt(fixture.attemptId)).score).toBe(0);
});

test("an object envelope instead of an array is rejected and stores nothing", async () => {
  const fixture = await startFixtureAttempt(3);
  const [q1] = fixture.questions;

  const envelope = {
    answers: [{ questionId: q1.questionId, optionId: q1.correctOptionId }],
    score: 99,
    isCorrect: true,
  };

  const result = await submitAttempt(fixture.userId, fixture.slug, envelope);

  expect(result.status).toBe("invalid_answers");
  const stored = await readAttempt(fixture.attemptId);
  expect(stored.submittedAt).toBeNull();
  expect(stored.score).toBeNull();
  expect(stored.shareToken).toBeNull();
  expect(await countAnswers(fixture.attemptId)).toBe(0);
});

test("a late submit is refused, stores nothing, and keeps the attempt used", async () => {
  const fixture = await startFixtureAttempt(3);
  const [q1] = fixture.questions;

  await registry.expireAttempt(fixture.attemptId);

  const result = await submitAttempt(fixture.userId, fixture.slug, [
    { questionId: q1.questionId, optionId: q1.correctOptionId },
  ]);

  expect(result.status).toBe("deadline_passed");
  if (result.status === "deadline_passed") {
    expect(result.slug).toBe(fixture.slug);
  }

  const stored = await readAttempt(fixture.attemptId);
  expect(stored.submittedAt).toBeNull();
  expect(stored.score).toBeNull();
  expect(stored.shareToken).toBeNull();
  expect(await countAnswers(fixture.attemptId)).toBe(0);

  const restart = await startAttempt(fixture.userId, fixture.slug);
  expect(restart.status).toBe("already_used");
});


test("two simultaneous submits: exactly one is accepted and the score is stored once", async () => {
  const fixture = await startFixtureAttempt(3);
  const [q1, q2] = fixture.questions;

  const answers = [
    { questionId: q1.questionId, optionId: q1.correctOptionId },
    { questionId: q2.questionId, optionId: q2.correctOptionId },
  ];

  const [first, second] = await Promise.all([
    submitAttempt(fixture.userId, fixture.slug, answers),
    submitAttempt(fixture.userId, fixture.slug, answers),
  ]);

  const statuses = [first.status, second.status].sort();
  expect(statuses).toEqual(["already_submitted", "submitted"]);

  const submitted = first.status === "submitted" ? first : second;
  const already = first.status === "already_submitted" ? first : second;
  if (submitted.status !== "submitted" || already.status !== "already_submitted") {
    return;
  }

  expect(already.score).toBe(submitted.score);
  expect(already.shareToken).toBe(submitted.shareToken);

  const stored = await readAttempt(fixture.attemptId);
  expect(stored.score).toBe(submitted.score);
  expect(stored.shareToken).toBe(submitted.shareToken);
  expect(await countAnswers(fixture.attemptId)).toBe(2);
});

test("resubmitting an accepted attempt changes nothing", async () => {
  const fixture = await startFixtureAttempt(3);
  const [q1] = fixture.questions;

  const first = await submitAttempt(fixture.userId, fixture.slug, [
    { questionId: q1.questionId, optionId: q1.correctOptionId },
  ]);
  expect(first.status).toBe("submitted");

  const before = await readAttempt(fixture.attemptId);

  const again = await submitAttempt(fixture.userId, fixture.slug, [
    { questionId: q1.questionId, optionId: q1.wrongOptionId },
  ]);

  expect(again.status).toBe("already_submitted");
  if (again.status === "already_submitted" && first.status === "submitted") {
    expect(again.score).toBe(first.score);
    expect(again.shareToken).toBe(first.shareToken);
  }

  const after = await readAttempt(fixture.attemptId);
  expect(after).toEqual(before);
  expect(await countAnswers(fixture.attemptId)).toBe(1);
});

test("options from another question, another quiz or thin air are rejected", async () => {
  const fixture = await startFixtureAttempt(3);
  const other = await startFixtureAttempt(2);
  const [q1, q2] = fixture.questions;

  const before = await readAttempt(fixture.attemptId);

  // An option that exists but belongs to a different question of the same quiz.
  const wrongQuestion = await submitAttempt(fixture.userId, fixture.slug, [
    { questionId: q1.questionId, optionId: q2.correctOptionId },
  ]);
  expect(wrongQuestion.status).toBe("invalid_answers");

  // An option from a different quiz entirely.
  const otherQuiz = await submitAttempt(fixture.userId, fixture.slug, [
    { questionId: q1.questionId, optionId: other.questions[0].correctOptionId },
  ]);
  expect(otherQuiz.status).toBe("invalid_answers");

  // A made-up ID.
  const madeUp = await submitAttempt(fixture.userId, fixture.slug, [
    { questionId: q1.questionId, optionId: "not-a-real-option-id" },
  ]);
  expect(madeUp.status).toBe("invalid_answers");

  expect(await readAttempt(fixture.attemptId)).toEqual(before);
  expect(await countAnswers(fixture.attemptId)).toBe(0);

  // The attempt is still usable for a correct submission.
  const accepted = await submitAttempt(fixture.userId, fixture.slug, [
    { questionId: q1.questionId, optionId: q1.correctOptionId },
  ]);
  expect(accepted.status).toBe("submitted");
});

test("a student cannot submit another student's attempt", async () => {
  const fixture = await startFixtureAttempt(3);
  const intruder = await registry.createUser();
  const [q1] = fixture.questions;

  const noAttempt = await submitAttempt(intruder.userId, fixture.slug, [
    { questionId: q1.questionId, optionId: q1.correctOptionId },
  ]);
  expect(noAttempt.status).toBe("not_found");

  const before = await readAttempt(fixture.attemptId);
  const unknownSlug = await submitAttempt(fixture.userId, "no-such-quiz-slug-for-this-test", []);
  expect(unknownSlug.status).toBe("not_found");

  expect(await readAttempt(fixture.attemptId)).toEqual(before);
});

test("an empty answers array is accepted and scores 0", async () => {
  const fixture = await startFixtureAttempt(3);

  const result = await submitAttempt(fixture.userId, fixture.slug, []);

  expect(result.status).toBe("submitted");
  if (result.status !== "submitted") {
    return;
  }

  expect(result.score).toBe(0);
  expect(result.total).toBe(3);
  expect((await readAttempt(fixture.attemptId)).score).toBe(0);
  expect(await countAnswers(fixture.attemptId)).toBe(0);
});

test("no returned object exposes correctness information", async () => {
  const fixture = await startFixtureAttempt(3);
  const [q1] = fixture.questions;

  const examBefore = await getExamData(fixture.userId, fixture.slug);
  const listBefore = await listQuizzes(fixture.userId);
  const quizBefore = await getQuizBySlug(fixture.slug, fixture.userId);

  expect(findCorrectnessKeys(examBefore)).toEqual([]);
  expect(findCorrectnessKeys(listBefore)).toEqual([]);
  expect(findCorrectnessKeys(quizBefore)).toEqual([]);

  const result = await submitAttempt(fixture.userId, fixture.slug, [
    { questionId: q1.questionId, optionId: q1.correctOptionId },
  ]);

  expect(findCorrectnessKeys(result)).toEqual([]);
  expect(findCorrectnessKeys(await listQuizzes(fixture.userId))).toEqual([]);
  expect(findCorrectnessKeys(await getQuizBySlug(fixture.slug, fixture.userId))).toEqual([]);
});

import { afterAll, expect, test } from "vitest";

import { getAnswerReview } from "../src/server/answer-review";
import { startAttempt } from "../src/server/attempts";
import { prisma } from "../src/server/db";
import { REFUSAL_SENTENCES, refusalFor } from "../src/server/refusals";
import { submitAttempt } from "../src/server/submissions";

import { createFixtureRegistry } from "./helpers/fixtures";

/**
 * Refusal sentences against the TEST database (brief: "Done when" 1; SPEC D5,
 * D6, D8; SPEC section 5).
 *
 * Every refusal is produced by the real service functions, so the status and
 * the sentence are the ones the application itself returns. Nothing here prints
 * a fixture id, email or slug.
 */

const registry = createFixtureRegistry(prisma);

afterAll(async () => {
  try {
    await registry.cleanup();
  } finally {
    await prisma.$disconnect();
  }
});

test("a second attempt is refused with a clear sentence", async () => {
  const user = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount: 3 });

  const started = await startAttempt(user.userId, quiz.slug);
  expect(started.status).toBe("started");
  if (started.status !== "started") {
    return;
  }
  registry.registerAttempt(started.attemptId);

  const [q1] = quiz.questions;
  const submitted = await submitAttempt(user.userId, quiz.slug, [
    { questionId: q1.questionId, optionId: q1.correctOptionId },
  ]);
  expect(submitted.status).toBe("submitted");

  const second = await startAttempt(user.userId, quiz.slug);
  expect(second.status).toBe("already_used");
  if (second.status !== "already_used") {
    return;
  }
  expect(second.reason).toBe("submitted");

  expect(refusalFor(second)).toEqual({
    headline: REFUSAL_SENTENCES.alreadyCompletedHeadline,
    detail: REFUSAL_SENTENCES.alreadyCompletedDetail,
  });
});

test("an expired attempt gets the time-up sentence, not the already-completed one", async () => {
  const user = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount: 3 });

  const started = await startAttempt(user.userId, quiz.slug);
  expect(started.status).toBe("started");
  if (started.status !== "started") {
    return;
  }
  registry.registerAttempt(started.attemptId);

  await registry.expireAttempt(started.attemptId);

  const second = await startAttempt(user.userId, quiz.slug);
  expect(second.status).toBe("already_used");
  if (second.status !== "already_used") {
    return;
  }
  expect(second.reason).toBe("expired");

  const sentence = refusalFor(second);
  expect(sentence).toEqual({
    headline: REFUSAL_SENTENCES.timeUpHeadline,
    detail: REFUSAL_SENTENCES.timeUpDetail,
  });
  expect(sentence?.headline).not.toBe(REFUSAL_SENTENCES.alreadyCompletedHeadline);
});

test("a late submit is refused with a clear sentence", async () => {
  const user = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount: 3 });

  const started = await startAttempt(user.userId, quiz.slug);
  expect(started.status).toBe("started");
  if (started.status !== "started") {
    return;
  }
  registry.registerAttempt(started.attemptId);

  await registry.expireAttempt(started.attemptId);

  const [q1] = quiz.questions;
  const late = await submitAttempt(user.userId, quiz.slug, [
    { questionId: q1.questionId, optionId: q1.correctOptionId },
  ]);
  expect(late.status).toBe("deadline_passed");
  if (late.status !== "deadline_passed") {
    return;
  }

  expect(refusalFor(late)).toEqual({
    headline: REFUSAL_SENTENCES.timeUpHeadline,
    detail: REFUSAL_SENTENCES.timeUpDetail,
  });

  // No score is stored, and the attempt still counts as the student's one attempt.
  const stored = await prisma.attempt.findUniqueOrThrow({
    where: { id: started.attemptId },
    select: { submittedAt: true, score: true, shareToken: true },
  });
  expect(stored.submittedAt).toBeNull();
  expect(stored.score).toBeNull();
  expect(stored.shareToken).toBeNull();

  const again = await startAttempt(user.userId, quiz.slug);
  expect(again.status).toBe("already_used");
});

test("a new attempt on a closed quiz is refused with a clear sentence", async () => {
  const user = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount: 3 });
  await registry.closeQuiz(quiz.quizId);

  const refused = await startAttempt(user.userId, quiz.slug);
  expect(refused.status).toBe("quiz_closed");
  if (refused.status !== "quiz_closed") {
    return;
  }

  expect(refusalFor(refused)).toEqual({
    headline: REFUSAL_SENTENCES.quizClosed,
    detail: null,
  });
});

test("the answer review is refused before the quiz closes with a clear sentence", async () => {
  const user = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount: 3 });

  const started = await startAttempt(user.userId, quiz.slug);
  expect(started.status).toBe("started");
  if (started.status !== "started") {
    return;
  }
  registry.registerAttempt(started.attemptId);

  const [q1] = quiz.questions;
  const submitted = await submitAttempt(user.userId, quiz.slug, [
    { questionId: q1.questionId, optionId: q1.correctOptionId },
  ]);
  expect(submitted.status).toBe("submitted");

  const review = await getAnswerReview(user.userId, quiz.slug);
  expect(review).toEqual({ status: "not_available" });
  if (review.status !== "not_available") {
    return;
  }

  expect(refusalFor(review)).toEqual({
    headline: REFUSAL_SENTENCES.reviewNotAvailable,
    detail: null,
  });
});

/** All six sentences, with the two headlines marked (they may omit a full stop). */
const ALL_SENTENCES: readonly { readonly value: string; readonly isHeadline: boolean }[] = [
  { value: REFUSAL_SENTENCES.alreadyCompletedHeadline, isHeadline: true },
  { value: REFUSAL_SENTENCES.alreadyCompletedDetail, isHeadline: false },
  { value: REFUSAL_SENTENCES.timeUpHeadline, isHeadline: true },
  { value: REFUSAL_SENTENCES.timeUpDetail, isHeadline: false },
  { value: REFUSAL_SENTENCES.quizClosed, isHeadline: false },
  { value: REFUSAL_SENTENCES.reviewNotAvailable, isHeadline: false },
];

test("every refusal sentence is a complete sentence without identifiers", () => {
  for (const { value, isHeadline } of ALL_SENTENCES) {
    expect(value.trim().length).toBeGreaterThan(0);
    expect(value).not.toContain("://");
    expect(value).not.toContain("@");
    // No run of 20 or more letters and digits (a token, id or hash would match).
    expect(value).not.toMatch(/[A-Za-z0-9]{20,}/);
    if (!isHeadline) {
      expect(value.endsWith(".")).toBe(true);
    }
  }
});

test("refusalFor returns null for non-refusal results", () => {
  const attemptId = "fixture-attempt-id";
  const slug = "fixture-quiz-slug";

  expect(refusalFor({ status: "started", attemptId, slug })).toBeNull();
  expect(refusalFor({ status: "resumed", attemptId, slug })).toBeNull();
  expect(refusalFor({ status: "not_found" })).toBeNull();

  expect(
    refusalFor({
      status: "submitted",
      attemptId,
      slug,
      score: 1,
      total: 3,
      shareToken: "fixture-share-token",
    }),
  ).toBeNull();
  expect(
    refusalFor({
      status: "already_submitted",
      attemptId,
      slug,
      score: 1,
      total: 3,
      shareToken: "fixture-share-token",
    }),
  ).toBeNull();
  expect(refusalFor({ status: "invalid_answers", slug })).toBeNull();

  expect(
    refusalFor({
      status: "available",
      review: { title: "Fixture Quiz", score: 0, total: 0, questionCount: 0, questions: [] },
    }),
  ).toBeNull();
});

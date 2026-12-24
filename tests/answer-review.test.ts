import { afterAll, expect, test } from "vitest";

import { getAnswerReview } from "../src/server/answer-review";
import { startAttempt } from "../src/server/attempts";
import { prisma } from "../src/server/db";
import { closeQuiz, reopenQuiz } from "../src/server/quiz-admin";
import { getAttemptResult } from "../src/server/results";
import { submitAttempt } from "../src/server/submissions";

import { createFixtureRegistry } from "./helpers/fixtures";

/**
 * Answer review against the TEST database (SPEC test 7).
 *
 * The review is only ever read through `getAnswerReview`, after a real
 * attempt was started and submitted, so the score and answers are the ones the
 * server stored. Fixture quizzes are unique per run, and close/reopen is only
 * ever called with a fixture slug.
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

/** Two right answers and one wrong answer: score 2 of 3. */
async function submitTwoRightOneWrong(fixture: StartedQuiz) {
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

/** Every key containing "correct" anywhere in a nested result. */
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

test("before the quiz closes the review is not_available with only a status key", async () => {
  const fixture = await startFixtureAttempt(3);
  await submitTwoRightOneWrong(fixture);

  const result = await getAnswerReview(fixture.userId, fixture.slug);

  expect(result).toEqual({ status: "not_available" });
  expect(Object.keys(result)).toEqual(["status"]);
});

test("before the quiz closes no explanation can reach the caller, even when one is stored", async () => {
  const fixture = await startFixtureAttempt(3);
  await submitTwoRightOneWrong(fixture);

  // Store explanations on the fixture questions while the quiz is still open.
  for (const question of fixture.questions) {
    await prisma.question.update({
      where: { id: question.questionId },
      data: { explanation: `Fixture explanation for ${question.questionId}.` },
    });
  }

  const result = await getAnswerReview(fixture.userId, fixture.slug);
  expect(result).toEqual({ status: "not_available" });
  expect(JSON.stringify(result)).not.toContain("Fixture explanation");

  // The result query exposes no explanation either.
  const stored = await getAttemptResult(fixture.userId, fixture.slug);
  expect(JSON.stringify(stored)).not.toContain("Fixture explanation");
});

test("after closeQuiz the review is available with the stored score and the answer key", async () => {
  const fixture = await startFixtureAttempt(3);
  await submitTwoRightOneWrong(fixture);

  expect((await closeQuiz(fixture.slug))?.isClosed).toBe(true);

  const stored = await getAttemptResult(fixture.userId, fixture.slug);
  expect(stored).not.toBeNull();
  if (stored === null) {
    return;
  }

  const result = await getAnswerReview(fixture.userId, fixture.slug);
  expect(result.status).toBe("available");
  if (result.status !== "available") {
    return;
  }

  expect(result.review.title).toBe(stored.title);
  expect(result.review.score).toBe(stored.score);
  expect(result.review.total).toBe(stored.total);
  expect(result.review.total).toBe(3);

  // Question order follows "position", so question N of the quiz is at index N-1.
  expect(result.review.questions.map((question) => question.number)).toEqual([1, 2, 3]);

  for (const [index, question] of result.review.questions.entries()) {
    expect(question.correctAnswer).toBe(`Fixture option 1 for question ${index + 1}.`);
    expect(question.text).toBe(`Fixture question ${index + 1} of 3.`);

    if (index < 2) {
      expect(question.yourAnswer).toBe(`Fixture option 1 for question ${index + 1}.`);
      expect(question.wasCorrect).toBe(true);
    } else {
      expect(question.yourAnswer).toBe(`Fixture option 2 for question ${index + 1}.`);
      expect(question.wasCorrect).toBe(false);
    }
  }

  expect(result.review.questions.filter((question) => question.wasCorrect)).toHaveLength(
    result.review.score,
  );
  expect(result.review.score).toBe(2);
});

test("after close an explanation is returned where one exists and null where it does not", async () => {
  const fixture = await startFixtureAttempt(3);
  await submitTwoRightOneWrong(fixture);

  // Question 1 has an explanation; questions 2 and 3 have none.
  await prisma.question.update({
    where: { id: fixture.questions[0].questionId },
    data: { explanation: "Fixture explanation for question 1." },
  });

  expect((await closeQuiz(fixture.slug))?.isClosed).toBe(true);

  const result = await getAnswerReview(fixture.userId, fixture.slug);
  expect(result.status).toBe("available");
  if (result.status !== "available") {
    return;
  }

  expect(result.review.questionCount).toBe(3);
  expect(result.review.total).toBe(3);

  expect(result.review.questions[0].explanation).toBe("Fixture explanation for question 1.");
  expect(result.review.questions[1].explanation).toBeNull();
  expect(result.review.questions[2].explanation).toBeNull();
});

test("a legacy attempt's review keeps a null total while questionCount reports the reviewed questions", async () => {
  const fixture = await startFixtureAttempt(3);
  await submitTwoRightOneWrong(fixture);

  await registry.clearAttemptSnapshots(fixture.attemptId);

  expect((await closeQuiz(fixture.slug))?.isClosed).toBe(true);

  const result = await getAnswerReview(fixture.userId, fixture.slug);
  expect(result.status).toBe("available");
  if (result.status !== "available") {
    return;
  }

  // The two numbers are kept separate: no fabricated denominator.
  expect(result.review.total).toBeNull();
  expect(result.review.questionCount).toBe(3);
  expect(result.review.score).toBe(2);
});

test("an unanswered question has a null yourAnswer, false wasCorrect and the real answer key", async () => {
  const fixture = await startFixtureAttempt(3);
  const [q1, q2] = fixture.questions;

  // Question 3 is left unanswered on purpose.
  const submitted = await submitAttempt(fixture.userId, fixture.slug, [
    { questionId: q1.questionId, optionId: q1.correctOptionId },
    { questionId: q2.questionId, optionId: q2.correctOptionId },
  ]);
  expect(submitted.status).toBe("submitted");

  expect((await closeQuiz(fixture.slug))?.isClosed).toBe(true);

  const result = await getAnswerReview(fixture.userId, fixture.slug);
  expect(result.status).toBe("available");
  if (result.status !== "available") {
    return;
  }

  const unanswered = result.review.questions[2];
  expect(unanswered.number).toBe(3);
  expect(unanswered.yourAnswer).toBeNull();
  expect(unanswered.wasCorrect).toBe(false);
  expect(unanswered.correctAnswer).toBe("Fixture option 1 for question 3.");
  expect(result.review.total).toBe(3);
  expect(result.review.score).toBe(2);
});

test("no attempt, an unsubmitted attempt and another user's attempt all return only not_found", async () => {
  // A submitted attempt on a closed quiz, owned by user A.
  const fixture = await startFixtureAttempt(3);
  await submitTwoRightOneWrong(fixture);

  // The other attempts must be created BEFORE the quiz closes: a closed quiz
  // refuses new attempts (SPEC D8), which startAttempt correctly enforces.
  const stranger = await registry.createUser();

  const inProgressUser = await registry.createUser();
  const inProgress = await startAttempt(inProgressUser.userId, fixture.slug);
  expect(inProgress.status).toBe("started");
  if (inProgress.status === "started") {
    registry.registerAttempt(inProgress.attemptId);
  }

  const expiredUser = await registry.createUser();
  const expired = await startAttempt(expiredUser.userId, fixture.slug);
  expect(expired.status).toBe("started");
  if (expired.status === "started") {
    registry.registerAttempt(expired.attemptId);
    await registry.expireAttempt(expired.attemptId);
  }

  // Now close the quiz: user A's review becomes available, the others stay out.
  expect((await closeQuiz(fixture.slug))?.isClosed).toBe(true);
  expect((await getAnswerReview(fixture.userId, fixture.slug)).status).toBe("available");

  for (const userId of [stranger.userId, inProgressUser.userId, expiredUser.userId]) {
    const result = await getAnswerReview(userId, fixture.slug);
    expect(result).toEqual({ status: "not_found" });
    expect(Object.keys(result)).toEqual(["status"]);
    expect(findCorrectnessKeys(result)).toEqual([]);
  }

  // An unknown slug.
  const unknown = await getAnswerReview(fixture.userId, "no-such-quiz-for-the-review-test");
  expect(unknown).toEqual({ status: "not_found" });
  expect(Object.keys(unknown)).toEqual(["status"]);
});

test("reopening the quiz makes the review unavailable again", async () => {
  const fixture = await startFixtureAttempt(3);
  await submitTwoRightOneWrong(fixture);

  expect((await closeQuiz(fixture.slug))?.isClosed).toBe(true);
  expect((await getAnswerReview(fixture.userId, fixture.slug)).status).toBe("available");

  expect((await reopenQuiz(fixture.slug))?.isClosed).toBe(false);

  const result = await getAnswerReview(fixture.userId, fixture.slug);
  expect(result).toEqual({ status: "not_available" });
  expect(Object.keys(result)).toEqual(["status"]);
});

/** The one sanitised message: no id, title, score or option text inside it. */
const ANSWER_KEY_UNREADABLE = "This answer key could not be read.";

test("a question with no correct option throws the sanitised answer-key error", async () => {
  const fixture = await startFixtureAttempt(3);
  await submitTwoRightOneWrong(fixture);
  expect((await closeQuiz(fixture.slug))?.isClosed).toBe(true);

  // Remove the answer key from question 2 only: clear the one correct option,
  // then confirm the database really has no correct option for that question.
  await prisma.option.update({
    where: { id: fixture.questions[1].correctOptionId },
    data: { isCorrect: false },
  });

  const correctLeft = await prisma.option.count({
    where: { questionId: fixture.questions[1].questionId, isCorrect: true },
  });
  expect(correctLeft).toBe(0);

  await expect(getAnswerReview(fixture.userId, fixture.slug)).rejects.toThrow(
    ANSWER_KEY_UNREADABLE,
  );

  // Restore, so the fixture is left exactly as created.
  await prisma.option.update({
    where: { id: fixture.questions[1].correctOptionId },
    data: { isCorrect: true },
  });
});

test("a question with several correct options throws the same sanitised error", async () => {
  const fixture = await startFixtureAttempt(3);
  await submitTwoRightOneWrong(fixture);
  expect((await closeQuiz(fixture.slug))?.isClosed).toBe(true);

  // Give question 1 two correct options, which makes the join return two rows.
  const added = await prisma.option.update({
    where: { id: fixture.questions[0].wrongOptionId },
    data: { isCorrect: true },
  });
  expect(added.isCorrect).toBe(true);

  await expect(getAnswerReview(fixture.userId, fixture.slug)).rejects.toThrow(
    ANSWER_KEY_UNREADABLE,
  );

  // Restore, so the fixture is left exactly as created.
  await prisma.option.update({
    where: { id: fixture.questions[0].wrongOptionId },
    data: { isCorrect: false },
  });
});

test("a submitted attempt on a closed quiz with no questions throws the sanitised error", async () => {
  // A fixture quiz with zero questions: the review query cannot return rows for it.
  const user = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount: 0 });
  expect(quiz.questions).toHaveLength(0);

  const started = await startAttempt(user.userId, quiz.slug);
  expect(started.status).toBe("started");
  if (started.status !== "started") {
    return;
  }
  registry.registerAttempt(started.attemptId);

  // An empty answer list is still a real, accepted submission (score 0).
  const submitted = await submitAttempt(user.userId, quiz.slug, []);
  expect(submitted.status).toBe("submitted");

  expect((await closeQuiz(quiz.slug))?.isClosed).toBe(true);

  await expect(getAnswerReview(user.userId, quiz.slug)).rejects.toThrow(ANSWER_KEY_UNREADABLE);
});

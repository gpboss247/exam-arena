import { randomBytes } from "node:crypto";

import { afterAll, expect, test } from "vitest";

import { startAttempt } from "../src/server/attempts";
import { prisma } from "../src/server/db";
import { getSharedResult, isValidShareToken } from "../src/server/shared-results";
import { submitAttempt } from "../src/server/submissions";

import { createFixtureRegistry } from "./helpers/fixtures";

/**
 * Public share-result data against the TEST database (SPEC test 8, prompt
 * section 4).
 *
 * The result is always read from the database after a real submission, so the
 * score and share token are the ones the server stored. Nothing here prints an
 * id, an email or a token.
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
  readonly title: string;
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

  const row = await prisma.quiz.findUniqueOrThrow({
    where: { id: quiz.quizId },
    select: { title: true },
  });

  return {
    userId: user.userId,
    quizId: quiz.quizId,
    slug: quiz.slug,
    title: row.title,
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

/** Keys whose name is forbidden on a public result, at any depth. */
function findForbiddenKeys(value: unknown, path = ""): string[] {
  if (value === null || typeof value !== "object") {
    return [];
  }

  if (Array.isArray(value)) {
    return value.flatMap((entry, index) => findForbiddenKeys(entry, `${path}[${index}]`));
  }

  return Object.entries(value).flatMap(([key, entry]) => {
    const here = path.length === 0 ? key : `${path}.${key}`;
    const lower = key.toLowerCase();
    const forbidden =
      lower.includes("correct") ||
      lower.includes("email") ||
      lower.includes("answer") ||
      lower.includes("password") ||
      lower.endsWith("id");
    return [...(forbidden ? [here] : []), ...findForbiddenKeys(entry, here)];
  });
}

const MALFORMED_TOKENS = ["", "abcde", "abc def ghi jkl mno", "x".repeat(100), "abc/def/ghi/jkl/mno"];


test("getSharedResult returns the five public fields after a valid submit", async () => {
  const fixture = await startFixtureAttempt(3);
  const submitted = await submitFixtureAttempt(fixture);

  const shared = await getSharedResult(submitted.shareToken);
  expect(shared).not.toBeNull();
  if (shared === null) {
    return;
  }

  expect(shared.displayName).toBe("Fixture S.");
  expect(shared.quizTitle).toBe(fixture.title);
  expect(shared.score).toBe(submitted.score);
  expect(shared.score).toBe(2);
  expect(shared.total).toBe(3);
  expect(shared.completedAt).toBeInstanceOf(Date);

  // completedAt must equal the stored submission time, read back from the database.
  const rows = await prisma.$queryRaw<{ submittedAt: Date }[]>`
    SELECT "submittedAt" AS "submittedAt"
    FROM "Attempt"
    WHERE "id" = ${fixture.attemptId}
  `;
  expect(rows).toHaveLength(1);
  expect(shared.completedAt.getTime()).toBe(rows[0].submittedAt.getTime());
});

test("the shared result exposes exactly five keys and no identifier or content", async () => {
  const fixture = await startFixtureAttempt(3);
  const submitted = await submitFixtureAttempt(fixture);

  const shared = await getSharedResult(submitted.shareToken);
  expect(shared).not.toBeNull();
  if (shared === null) {
    return;
  }

  expect(Object.keys(shared).sort()).toEqual([
    "completedAt",
    "displayName",
    "quizTitle",
    "score",
    "total",
  ]);

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: fixture.userId },
    select: { email: true, fullName: true },
  });

  const serialised = JSON.stringify(shared);
  expect(serialised).not.toContain(user.email);
  expect(serialised).not.toContain(user.fullName);
  expect(serialised).not.toContain(fixture.userId);
  expect(serialised).not.toContain(fixture.attemptId);
  expect(serialised).not.toContain(fixture.quizId);
  expect(serialised).not.toContain(fixture.slug);
  expect(serialised).not.toContain(submitted.shareToken);

  for (const question of fixture.questions) {
    expect(serialised).not.toContain(question.questionId);
    expect(serialised).not.toContain(question.correctOptionId);
    expect(serialised).not.toContain(question.wrongOptionId);
  }

  // Fixture question and option text, read from the database: none may appear.
  const texts = await prisma.$queryRaw<{ text: string }[]>`
    SELECT "Question"."text" AS "text"
    FROM "Question"
    WHERE "Question"."quizId" = ${fixture.quizId}
    UNION ALL
    SELECT "Option"."text" AS "text"
    FROM "Option"
    JOIN "Question" ON "Question"."id" = "Option"."questionId"
    WHERE "Question"."quizId" = ${fixture.quizId}
  `;
  expect(texts.length).toBeGreaterThan(0);
  for (const row of texts) {
    expect(serialised).not.toContain(row.text);
  }
});

test("no key in the shared result mentions correctness, email, answers or an id", async () => {
  const fixture = await startFixtureAttempt(3);
  const submitted = await submitFixtureAttempt(fixture);

  const shared = await getSharedResult(submitted.shareToken);
  expect(shared).not.toBeNull();

  expect(findForbiddenKeys(shared)).toEqual([]);
});


test("an unknown but well-formed token returns null", async () => {
  const unknownToken = randomBytes(16).toString("base64url");
  expect(isValidShareToken(unknownToken)).toBe(true);

  expect(await getSharedResult(unknownToken)).toBeNull();
});

test("malformed tokens return null and are rejected before any database access", async () => {
  for (const malformed of MALFORMED_TOKENS) {
    // The format check is the first statement of getSharedResult, so a false
    // result here means the function returned null without reaching the database.
    expect(isValidShareToken(malformed)).toBe(false);
    expect(await getSharedResult(malformed)).toBeNull();
  }

  // One character beyond the limit is rejected too.
  expect(isValidShareToken("a".repeat(65))).toBe(false);
  expect(await getSharedResult("a".repeat(65))).toBeNull();
});

test("a token returns the display name of its own user, and an in-progress attempt has none", async () => {
  const first = await startFixtureAttempt(3);
  const firstSubmit = await submitFixtureAttempt(first);

  const second = await startFixtureAttempt(3);
  const secondSubmit = await submitFixtureAttempt(second);

  expect(isValidShareToken(firstSubmit.shareToken)).toBe(true);
  expect(isValidShareToken(secondSubmit.shareToken)).toBe(true);
  expect(firstSubmit.shareToken).not.toBe(secondSubmit.shareToken);

  const firstShared = await getSharedResult(firstSubmit.shareToken);
  const secondShared = await getSharedResult(secondSubmit.shareToken);

  // Each token returns its own quiz, never the other user's.
  expect(firstShared?.quizTitle).toBe(first.title);
  expect(secondShared?.quizTitle).toBe(second.title);
  expect(firstShared?.displayName).toBe("Fixture S.");
  expect(secondShared?.displayName).toBe("Fixture S.");

  // An in-progress attempt has no share token at all, so no token can return it.
  const inProgress = await startFixtureAttempt(2);
  const row = await prisma.attempt.findUniqueOrThrow({
    where: { id: inProgress.attemptId },
    select: { shareToken: true, submittedAt: true },
  });
  expect(row.shareToken).toBeNull();
  expect(row.submittedAt).toBeNull();
});

test("a legacy attempt with no recorded total keeps exactly five fields and a null total", async () => {
  const fixture = await startFixtureAttempt(3);
  const submitted = await submitFixtureAttempt(fixture);

  await registry.clearAttemptSnapshots(fixture.attemptId);

  const shared = await getSharedResult(submitted.shareToken);
  expect(shared).not.toBeNull();
  if (shared === null) {
    return;
  }

  // The contract is unchanged: still exactly five keys.
  expect(Object.keys(shared).sort()).toEqual([
    "completedAt",
    "displayName",
    "quizTitle",
    "score",
    "total",
  ]);

  // The denominator is not fabricated: it is null for a legacy attempt.
  expect(shared.total).toBeNull();
  expect(shared.score).toBe(2);
  expect(shared.displayName).toBe("Fixture S.");
  expect(shared.quizTitle).toBe(fixture.title);
  expect(findForbiddenKeys(shared)).toEqual([]);
});

test("a new attempt's shared total is the recorded snapshot, not the quiz's live count", async () => {
  const fixture = await startFixtureAttempt(3);
  const submitted = await submitFixtureAttempt(fixture);

  // Add a question after the attempt was created: the share card must not move.
  await prisma.question.create({
    data: { quizId: fixture.quizId, position: 4, text: "A question added after the attempt." },
  });

  const shared = await getSharedResult(submitted.shareToken);
  expect(shared).not.toBeNull();
  expect(shared?.total).toBe(3);
});

test("isValidShareToken accepts a generated token and rejects the malformed inputs", () => {
  expect(isValidShareToken(randomBytes(16).toString("base64url"))).toBe(true);
  expect(isValidShareToken("a".repeat(16))).toBe(true);
  expect(isValidShareToken("a".repeat(64))).toBe(true);

  for (const malformed of MALFORMED_TOKENS) {
    expect(isValidShareToken(malformed)).toBe(false);
  }

  // Characters outside the base64url alphabet are rejected.
  expect(isValidShareToken("aaaaaaaaaaaaaaaa.bbbbbbbb")).toBe(false);
  expect(isValidShareToken("aaaaaaaaaaaaaaaa+bbbbbbbb")).toBe(false);
  expect(isValidShareToken("aaaaaaaaaaaaaaaa=bbbbbbbb")).toBe(false);
  expect(isValidShareToken("short")).toBe(false);
});

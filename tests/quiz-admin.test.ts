import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { afterAll, expect, test } from "vitest";

import { prisma } from "../src/server/db";
import { closeQuiz, reopenQuiz } from "../src/server/quiz-admin";
import { getQuizBySlug } from "../src/server/quizzes";

import { createFixtureRegistry } from "./helpers/fixtures";

/**
 * Quiz administration against the TEST database.
 *
 * Only fixture quizzes are ever closed or reopened here: their slugs are unique
 * per run, so the demo quizzes are never touched.
 */

const registry = createFixtureRegistry(prisma);

afterAll(async () => {
  try {
    await registry.cleanup();
  } finally {
    await prisma.$disconnect();
  }
});

const UNKNOWN_SLUG = "no-such-quiz-for-the-quiz-admin-test";

/** How many fixture quizzes exist, counted by slug prefix in one statement. */
async function countFixtureQuizzes(): Promise<number> {
  const rows = await prisma.$queryRaw<{ total: number }[]>`
    SELECT count(*)::int AS "total"
    FROM "Quiz"
    WHERE "Quiz"."slug" LIKE 'fixture-quiz-%'
  `;

  return rows[0].total;
}

test("closeQuiz closes the quiz and reports the closure from the database clock", async () => {
  const quiz = await registry.createQuiz({ questionCount: 2 });

  const before = await getQuizBySlug(quiz.slug, null);
  expect(before?.isClosed).toBe(false);

  const closure = await closeQuiz(quiz.slug);
  expect(closure).not.toBeNull();
  if (closure === null) {
    return;
  }

  expect(closure.slug).toBe(quiz.slug);
  expect(closure.closesAt).toBeInstanceOf(Date);
  expect(closure.isClosed).toBe(true);

  // getQuizBySlug independently agrees that the quiz is closed.
  const after = await getQuizBySlug(quiz.slug, null);
  expect(after?.isClosed).toBe(true);
});

test("reopenQuiz leaves the quiz open with closesAt between 364 and 366 days ahead", async () => {
  const quiz = await registry.createQuiz({ questionCount: 2 });

  // Start from a closed quiz so reopening has an effect to observe.
  expect((await closeQuiz(quiz.slug))?.isClosed).toBe(true);

  const closure = await reopenQuiz(quiz.slug);
  expect(closure).not.toBeNull();
  if (closure === null) {
    return;
  }

  expect(closure.slug).toBe(quiz.slug);
  expect(closure.isClosed).toBe(false);

  // Compare against the database clock in SQL, never the app server clock.
  const rows = await prisma.$queryRaw<{ inRange: boolean }[]>`
    SELECT (now() + interval '364 days' <= "Quiz"."closesAt"
            AND "Quiz"."closesAt" <= now() + interval '366 days') AS "inRange"
    FROM "Quiz"
    WHERE "Quiz"."slug" = ${quiz.slug}
  `;
  expect(rows).toHaveLength(1);
  expect(rows[0].inRange).toBe(true);

  const after = await getQuizBySlug(quiz.slug, null);
  expect(after?.isClosed).toBe(false);
});

test("an unknown slug returns null from both functions and changes nothing", async () => {
  const quiz = await registry.createQuiz({ questionCount: 2 });
  const before = await countFixtureQuizzes();

  expect(await closeQuiz(UNKNOWN_SLUG)).toBeNull();
  expect(await reopenQuiz(UNKNOWN_SLUG)).toBeNull();

  // No row was created, updated or removed by the two calls.
  expect(await countFixtureQuizzes()).toBe(before);

  // The transaction rollback would hide a phantom write; read the row anyway.
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "Quiz"."id" AS "id"
    FROM "Quiz"
    WHERE "Quiz"."slug" = ${UNKNOWN_SLUG}
  `;
  expect(rows).toHaveLength(0);

  // The untouched fixture quiz is still open.
  expect((await getQuizBySlug(quiz.slug, null))?.isClosed).toBe(false);
});

test("closing one quiz does not change another quiz", async () => {
  const first = await registry.createQuiz({ questionCount: 2 });
  const second = await registry.createQuiz({ questionCount: 2 });

  expect((await closeQuiz(first.slug))?.isClosed).toBe(true);

  const firstAfter = await getQuizBySlug(first.slug, null);
  const secondAfter = await getQuizBySlug(second.slug, null);

  expect(firstAfter?.isClosed).toBe(true);
  expect(secondAfter?.isClosed).toBe(false);
});

test("no file under src/app or src/components imports quiz-admin", () => {
  const roots = ["src/app", "src/components"];
  const importPattern = /quiz-admin/;
  const offenders: string[] = [];

  for (const root of roots) {
    const entries = readdirSync(root, { recursive: true, withFileTypes: true });

    for (const entry of entries) {
      if (!entry.isFile()) {
        continue;
      }

      const path = join(entry.parentPath, entry.name);
      if (importPattern.test(readFileSync(path, "utf8"))) {
        offenders.push(path);
      }
    }
  }

  expect(offenders).toEqual([]);
});

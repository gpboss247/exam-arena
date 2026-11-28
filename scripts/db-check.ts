import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { pgAdapterOptions } from "../src/server/pg-options";

/**
 * Development database integrity check. Reads DATABASE_URL only.
 * Verified counts must match the seed; totals for users, attempts and
 * attempt answers are informational and never fail the check.
 * Run with `npm.cmd run db:check`.
 */

const SEEDED_SLUGS = ["web-development-fundamentals", "general-knowledge-challenge"];

const EXPECTED = {
  demoUsers: 15,
  quizzes: 2,
  questions: 20,
  options: 80,
  questionsPerQuiz: 10,
  optionsPerQuestion: 4,
  correctOptionsPerQuestion: 1,
};

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl || databaseUrl.trim().length === 0) {
  throw new Error("DATABASE_URL is missing. The check needs the development database URL in .env.");
}

const adapter = new PrismaPg(pgAdapterOptions(databaseUrl));
const prisma = new PrismaClient({ adapter });

const failures: string[] = [];

function check(label: string, actual: number, expected: number) {
  const pass = actual === expected;
  if (!pass) {
    failures.push(`${label}: expected ${expected}, found ${actual}`);
  }
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}: ${actual} (expected ${expected})`);
}

async function main() {
  console.log("Development database check\n");

  const demoUsers = await prisma.user.count({
    where: { email: { endsWith: "@examarena.test" } },
  });
  check("Users with @examarena.test email", demoUsers, EXPECTED.demoUsers);

  const quizzes = await prisma.quiz.findMany({
    where: { slug: { in: SEEDED_SLUGS } },
    select: {
      slug: true,
      title: true,
      _count: { select: { questions: true } },
      questions: {
        select: {
          position: true,
          text: true,
          _count: { select: { options: true } },
          options: {
            select: { isCorrect: true },
          },
        },
      },
    },
    orderBy: { slug: "asc" },
  });

  check("Seeded quizzes", quizzes.length, EXPECTED.quizzes);

  const questions = quizzes.flatMap((quiz) => quiz.questions);
  const optionsCount = questions.reduce((sum, question) => sum + question._count.options, 0);

  check("Questions in seeded quizzes", questions.length, EXPECTED.questions);
  check("Options in those questions", optionsCount, EXPECTED.options);

  for (const quiz of quizzes) {
    check(`Questions in "${quiz.title}"`, quiz._count.questions, EXPECTED.questionsPerQuiz);
  }

  let badOptionCounts = 0;
  let badCorrectCounts = 0;
  for (const question of questions) {
    if (question._count.options !== EXPECTED.optionsPerQuestion) {
      badOptionCounts += 1;
    }
    const correct = question.options.filter((option) => option.isCorrect).length;
    if (correct !== EXPECTED.correctOptionsPerQuestion) {
      badCorrectCounts += 1;
    }
  }

  check("Questions with exactly 4 options", questions.length - badOptionCounts, questions.length);
  check("Questions with exactly 1 correct option", questions.length - badCorrectCounts, questions.length);

  // Informational only; never fails the check.
  const [totalUsers, totalAttempts, totalAttemptAnswers] = await Promise.all([
    prisma.user.count(),
    prisma.attempt.count(),
    prisma.attemptAnswer.count(),
  ]);

  console.log("\nInformation only (never fails this check):");
  console.log(`  Total users: ${totalUsers}`);
  console.log(`  Total attempts: ${totalAttempts}`);
  console.log(`  Total attempt answers: ${totalAttemptAnswers}`);

  if (failures.length > 0) {
    console.error("\nDatabase check FAILED:");
    for (const failure of failures) {
      console.error(`  - ${failure}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log("\nDatabase check passed.");
}

main()
  .catch((error: unknown) => {
    console.error("Database check error:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

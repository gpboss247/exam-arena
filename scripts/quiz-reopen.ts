import "dotenv/config";
import { prisma } from "../src/server/db";
import { reopenQuiz } from "../src/server/quiz-admin";

/**
 * Reopen one quiz for everyone: `closesAt` becomes 365 days ahead (SPEC D12).
 *
 * Usage: npm.cmd run quiz:reopen -- <quiz-slug>
 *
 * The slug is validated before any database access, so a missing or malformed
 * argument never writes anything. This is the only way to reopen a quiz: no
 * page, Server Action or component can do it.
 */

const USAGE =
  "Usage: npm.cmd run quiz:reopen -- <quiz-slug>  (lowercase letters, digits and hyphens)";

const SLUG_PATTERN = /^[a-z0-9-]{1,100}$/;

async function main(): Promise<number> {
  const slug = process.argv[2];

  if (slug === undefined || !SLUG_PATTERN.test(slug)) {
    console.error(USAGE);
    return 1;
  }

  const closure = await reopenQuiz(slug);
  if (closure === null) {
    console.error("No quiz with that slug.");
    return 1;
  }

  // Only these three facts: never a connection string, host or environment value.
  console.log(`slug: ${closure.slug}`);
  console.log(`closesAt: ${closure.closesAt.toISOString()}`);
  console.log(`isClosed: ${closure.isClosed}`);

  return 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error("quiz:reopen failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

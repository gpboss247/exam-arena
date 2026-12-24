import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "vitest";

/**
 * Source-level gating guard (SPEC test 20). No database.
 *
 * `Question.explanation` is correctness-related data: it may only be read by the
 * authorized answer-review query, whose SQL returns nothing unless the student's
 * attempt is submitted and the quiz has closed. This test reads the source and
 * fails if any other server module, page or component mentions it.
 *
 * The two allowed files are the gated query itself and the review page that
 * renders it. Nothing else may touch the field.
 *
 * Roots are relative to the working directory, the same convention as the
 * `quiz-admin` import guard, so the test works on Windows and POSIX alike.
 */

const SOURCE_ROOTS = ["src/server", "src/app", "src/components"];

const ALLOWED = new Set([
  join("src", "server", "answer-review.ts"),
  join("src", "app", "quizzes", "[slug]", "review", "page.tsx"),
]);

function collectSourceFiles(): string[] {
  const files: string[] = [];

  for (const root of SOURCE_ROOTS) {
    const entries = readdirSync(root, { recursive: true, withFileTypes: true });

    for (const entry of entries) {
      if (!entry.isFile()) {
        continue;
      }
      if (!entry.name.endsWith(".ts") && !entry.name.endsWith(".tsx")) {
        continue;
      }
      files.push(join(entry.parentPath, entry.name));
    }
  }

  return files;
}

describe("explanation gating", () => {
  const sourceFiles = collectSourceFiles();

  test("the source tree was found", () => {
    expect(sourceFiles.length).toBeGreaterThan(10);
  });

  test("only the authorized answer-review query and its page mention explanation", () => {
    const offenders: string[] = [];

    for (const file of sourceFiles) {
      if (!/\bexplanation\b/i.test(readFileSync(file, "utf8"))) {
        continue;
      }
      if (!ALLOWED.has(file)) {
        offenders.push(file);
      }
    }

    expect(offenders).toEqual([]);
  });

  test("the attempt, quiz, result and share queries select neither explanation nor isCorrect", () => {
    const guarded = [
      join("src", "server", "attempts.ts"),
      join("src", "server", "quizzes.ts"),
      join("src", "server", "results.ts"),
      join("src", "server", "shared-results.ts"),
    ];

    for (const file of guarded) {
      const contents = readFileSync(file, "utf8");
      // This conservative whole-file check also catches quoted identifiers in comments.
      expect(contents).not.toContain('"explanation"');
      expect(contents).not.toContain('"isCorrect"');
    }
  });
});

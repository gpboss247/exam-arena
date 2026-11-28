#!/usr/bin/env node
/**
 * Environment validation for database commands.
 *
 * Usage (wired into package.json):
 *   node scripts/check-db-env.mjs --dev    # requires DATABASE_URL
 *   node scripts/check-db-env.mjs --test   # requires DATABASE_URL_TEST and DATABASE_URL,
 *                                          # and they must differ
 *
 * Loads .env through dotenv and reports only whether a variable is defined.
 * It never prints a variable's value, so no connection string or password leaks.
 */
import "dotenv/config";

const mode = process.argv[2];

const isSet = (name) => {
  const value = process.env[name];
  return typeof value === "string" && value.trim().length > 0;
};

const report = (name) => console.log(`  ${name}: ${isSet(name) ? "defined" : "MISSING"}`);

const fail = (lines) => {
  for (const line of lines) console.error(line);
  process.exit(1);
};

if (mode === "--dev") {
  if (!isSet("DATABASE_URL")) {
    fail([
      "Database environment check failed for the development database.",
      "  DATABASE_URL: MISSING",
      "Set DATABASE_URL in .env (see .env.example) and run the command again.",
    ]);
  }
  report("DATABASE_URL");
  console.log("Development database environment OK.");
  process.exit(0);
}

if (mode === "--test") {
  const problems = [];
  if (!isSet("DATABASE_URL_TEST")) {
    problems.push("  DATABASE_URL_TEST: MISSING");
  }
  if (!isSet("DATABASE_URL")) {
    problems.push("  DATABASE_URL: MISSING (required as the safety comparison)");
  }
  if (problems.length === 0 && process.env.DATABASE_URL_TEST.trim() === process.env.DATABASE_URL.trim()) {
    problems.push("  DATABASE_URL_TEST is identical to DATABASE_URL.");
  }

  if (problems.length > 0) {
    fail([
      "Database environment check failed for the test database.",
      ...problems,
      "The test database must be a separate project from the development database.",
    ]);
  }

  report("DATABASE_URL");
  report("DATABASE_URL_TEST");
  console.log("Test database environment OK (separate from the development database).");
  process.exit(0);
}

fail([
  "Unknown mode. Use --dev or --test.",
  "Example: node scripts/check-db-env.mjs --dev",
]);

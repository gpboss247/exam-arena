#!/usr/bin/env node
/**
 * Environment validation for database commands.
 *
 * Usage (wired into package.json):
 *   node scripts/check-db-env.mjs --dev    # requires DATABASE_URL
 *   node scripts/check-db-env.mjs --test   # requires DATABASE_URL_TEST and DATABASE_URL,
 *                                          # and they must differ
 *   node scripts/check-db-env.mjs --prod   # requires DATABASE_URL_PROD_MIGRATIONS and
 *                                          # validates the production endpoint and TLS
 *
 * Loads .env through dotenv and reports only whether a variable is defined.
 * It never prints a variable's value, so no connection string or password leaks.
 */
import "dotenv/config";

/**
 * Expected production migration endpoint (shared session pooler, port 5432,
 * Prisma role). These are endpoint identifiers, not credentials.
 *
 * The Prisma 7.10.1 migration engine accepts sslmode=require together with
 * sslcert and sslaccept=strict for CA and hostname verification. It ignores
 * sslrootcert, so that parameter is rejected here rather than silently passing.
 */
const PROD_HOST = "aws-1-eu-west-1.pooler.supabase.com";
const PROD_PORT = "5432";
const PROD_DATABASE = "/postgres";
const PROD_USERNAME = "prisma.ndqtpsbzrztudfxcpypy";
const PROD_SSLMODE = "require";
const PROD_SSLACCEPT = "strict";
const PROD_SSLCERT = "C:/Tools/supabase-root.crt";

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

if (mode === "--prod") {
  const rawProd = process.env.DATABASE_URL_PROD_MIGRATIONS;
  const prodUrl = typeof rawProd === "string" ? rawProd.trim() : "";

  if (prodUrl.length === 0) {
    fail([
      "Database environment check failed for the production migration database.",
      "  DATABASE_URL_PROD_MIGRATIONS: MISSING",
      "Set DATABASE_URL_PROD_MIGRATIONS in .env (see .env.example) and run the command again.",
    ]);
  }

  let url;
  try {
    url = new URL(prodUrl);
  } catch {
    fail([
      "Database environment check failed for the production migration database.",
      "  DATABASE_URL_PROD_MIGRATIONS is not a parseable URL.",
    ]);
  }

  const problems = [];

  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    problems.push("  DATABASE_URL_PROD_MIGRATIONS does not use a PostgreSQL scheme.");
  }

  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (host !== PROD_HOST) {
    problems.push("  DATABASE_URL_PROD_MIGRATIONS does not point at the production pooler host.");
  }
  if (url.port !== PROD_PORT) {
    problems.push(`  DATABASE_URL_PROD_MIGRATIONS must use port ${PROD_PORT}.`);
  }
  if (url.pathname !== PROD_DATABASE) {
    problems.push("  DATABASE_URL_PROD_MIGRATIONS must target the production database.");
  }

  let username = null;
  try {
    username = decodeURIComponent(url.username);
  } catch {
    username = null;
  }
  if (username !== PROD_USERNAME) {
    problems.push("  DATABASE_URL_PROD_MIGRATIONS must use the production migration role.");
  }

  if (url.password.length === 0) {
    problems.push("  DATABASE_URL_PROD_MIGRATIONS password is missing or empty.");
  }

  if (url.searchParams.has("sslrootcert")) {
    problems.push(
      "  DATABASE_URL_PROD_MIGRATIONS must not use sslrootcert; use sslcert with sslmode=require and sslaccept=strict.",
    );
  }

  const requireSingleParam = (name, expected, rule) => {
    const values = url.searchParams.getAll(name);
    if (values.length === 0) {
      problems.push(`  DATABASE_URL_PROD_MIGRATIONS is missing ${name}.`);
      return;
    }
    if (values.length > 1) {
      problems.push(`  DATABASE_URL_PROD_MIGRATIONS has more than one ${name} parameter.`);
      return;
    }
    if (values[0] !== expected) {
      problems.push(`  DATABASE_URL_PROD_MIGRATIONS has an invalid ${name} value (${rule}).`);
    }
  };

  requireSingleParam("sslmode", PROD_SSLMODE, "must be require");
  requireSingleParam("sslaccept", PROD_SSLACCEPT, "must be strict");
  requireSingleParam("sslcert", PROD_SSLCERT, "must be the absolute path to the Supabase root certificate");

  if (problems.length === 0) {
    const devUrl = process.env.DATABASE_URL?.trim();
    const testUrl = process.env.DATABASE_URL_TEST?.trim();
    if (devUrl === prodUrl) {
      problems.push("  DATABASE_URL_PROD_MIGRATIONS is identical to DATABASE_URL.");
    }
    if (testUrl === prodUrl) {
      problems.push("  DATABASE_URL_PROD_MIGRATIONS is identical to DATABASE_URL_TEST.");
    }
  }

  if (problems.length > 0) {
    fail([
      "Database environment check failed for the production migration database.",
      ...problems,
      "The production migration URL must use the production session pooler on port 5432, the production database and Prisma role, and TLS with sslmode=require, sslaccept=strict and sslcert.",
    ]);
  }

  report("DATABASE_URL_PROD_MIGRATIONS");
  console.log("Production migration environment OK.");
  process.exit(0);
}

fail([
  "Unknown mode. Use --dev, --test or --prod.",
  "Example: node scripts/check-db-env.mjs --dev",
]);

-- P1: pass marks, attempt snapshots and question explanations.
--
-- Additive, forward-only and atomic. Nothing in this file edits an applied
-- migration, deletes data or backfills historical attempt data.
--
-- The whole migration is one transaction: the four nullable columns, the three
-- CHECK constraints and the narrowly scoped 60% configuration UPDATE either all
-- apply or none of them do. Table locks acquired by the ALTER TABLE statements
-- are held until COMMIT, so the lock window covers every statement below.
--
-- PostgreSQL scans the existing rows of a table when a CHECK constraint is added
-- (constraint validation), even when the newly added nullable columns contain
-- only NULL values that satisfy the constraint. Validation is therefore not
-- free: it reads each affected table once. Both "Attempt" constraints are
-- combined into a single ALTER TABLE statement so the table is validated once
-- instead of twice. Run this outside a busy window.

BEGIN;

-- 1. Four nullable columns. No default values: every existing row stays valid
--    and unset, so legacy attempts keep an unrecorded total and pass mark.
ALTER TABLE "Quiz"     ADD COLUMN "passPercentage" INTEGER;
ALTER TABLE "Attempt"  ADD COLUMN "passPercentage" INTEGER;
ALTER TABLE "Attempt"  ADD COLUMN "totalQuestions" INTEGER;
ALTER TABLE "Question" ADD COLUMN "explanation"    TEXT;

-- 2. CHECK constraints. NULL is allowed everywhere. Both "Attempt" constraints
--    are added in one statement so existing rows are validated once.
ALTER TABLE "Quiz"
  ADD CONSTRAINT "Quiz_passPercentage_check"
  CHECK ("passPercentage" IS NULL
         OR ("passPercentage" >= 1 AND "passPercentage" <= 100));

ALTER TABLE "Attempt"
  ADD CONSTRAINT "Attempt_passPercentage_check"
  CHECK ("passPercentage" IS NULL
         OR ("passPercentage" >= 1 AND "passPercentage" <= 100)),
  ADD CONSTRAINT "Attempt_totalQuestions_check"
  CHECK ("totalQuestions" IS NULL OR "totalQuestions" >= 0);

-- 3. Configuration only: the approved 60% pass mark for the two existing
--    initial quizzes. Narrowly scoped to these two slugs and applied only
--    while the value is still NULL, so a re-run changes nothing.
--    This is NOT an Attempt backfill: Attempt.passPercentage and
--    Attempt.totalQuestions remain NULL for every existing attempt.
UPDATE "Quiz"
   SET "passPercentage" = 60
 WHERE "slug" IN ('general-knowledge-challenge', 'web-development-fundamentals')
   AND "passPercentage" IS NULL;

COMMIT;

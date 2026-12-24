import { afterAll, expect, test } from "vitest";

import { startAttempt, type StartAttemptResult } from "../src/server/attempts";
import { prisma } from "../src/server/db";

import { createFixtureRegistry } from "./helpers/fixtures";

/**
 * Attempt rules against the TEST database (SPEC D4, D5, D8; tests 13 and 4).
 * Every time decision is made by the database, so assertions compare in
 * PostgreSQL rather than in JavaScript.
 */

const registry = createFixtureRegistry(prisma);

afterAll(async () => {
  try {
    await registry.cleanup();
  } finally {
    await prisma.$disconnect();
  }
});

async function countAttempts(userId: string, quizId: string): Promise<number> {
  return prisma.attempt.count({ where: { userId, quizId } });
}

test("a second start after a submitted attempt is refused and only one row exists", async () => {
  const user = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount: 3 });

  const first = await startAttempt(user.userId, quiz.slug);
  expect(first.status).toBe("started");
  if (first.status !== "started") {
    return;
  }
  registry.registerAttempt(first.attemptId);

  await prisma.attempt.update({
    where: { id: first.attemptId },
    data: { submittedAt: new Date(), score: 0, shareToken: `fixture-share-${first.attemptId}` },
  });

  const second = await startAttempt(user.userId, quiz.slug);
  expect(second.status).toBe("already_used");
  if (second.status === "already_used") {
    expect(second.reason).toBe("submitted");
  }

  expect(await countAttempts(user.userId, quiz.quizId)).toBe(1);
});

test("a second start after the deadline passed is refused and still leaves one row", async () => {
  const user = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount: 3 });

  const first = await startAttempt(user.userId, quiz.slug);
  expect(first.status).toBe("started");
  if (first.status !== "started") {
    return;
  }
  registry.registerAttempt(first.attemptId);

  await registry.expireAttempt(first.attemptId);

  const second = await startAttempt(user.userId, quiz.slug);
  expect(second.status).toBe("already_used");
  if (second.status === "already_used") {
    expect(second.reason).toBe("expired");
  }

  expect(await countAttempts(user.userId, quiz.quizId)).toBe(1);
});

test("five simultaneous starts create exactly one attempt", async () => {
  const user = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount: 3 });

  const results = await Promise.all(
    Array.from({ length: 5 }, () => startAttempt(user.userId, quiz.slug)),
  );

  const startedCount = results.filter((result) => result.status === "started").length;
  const resumedCount = results.filter((result) => result.status === "resumed").length;

  expect(startedCount).toBe(1);
  expect(resumedCount).toBe(4);
  expect(await countAttempts(user.userId, quiz.quizId)).toBe(1);
});

test("deadlineAt minus startedAt equals the quiz time limit, compared in PostgreSQL", async () => {
  const user = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount: 3, timeLimitSeconds: 900 });

  const started = await startAttempt(user.userId, quiz.slug);
  expect(started.status).toBe("started");
  if (started.status !== "started") {
    return;
  }
  registry.registerAttempt(started.attemptId);

  const rows = await prisma.$queryRaw<{ intervalMatches: boolean }[]>`
    SELECT ("Attempt"."deadlineAt" - "Attempt"."startedAt")
           = ("Quiz"."timeLimitSeconds" * interval '1 second') AS "intervalMatches"
    FROM "Attempt"
    JOIN "Quiz" ON "Quiz"."id" = "Attempt"."quizId"
    WHERE "Attempt"."id" = ${started.attemptId}
  `;

  expect(rows).toHaveLength(1);
  expect(rows[0].intervalMatches).toBe(true);
});

test("a closed quiz refuses a new start but resumes an in-progress attempt", async () => {
  const quiz = await registry.createQuiz({ questionCount: 3, closesInDays: 1 });
  const userInProgress = await registry.createUser();
  const userWithoutAttempt = await registry.createUser();

  const started = await startAttempt(userInProgress.userId, quiz.slug);
  expect(started.status).toBe("started");
  if (started.status === "started") {
    registry.registerAttempt(started.attemptId);
  }

  await registry.closeQuiz(quiz.quizId);

  const refused = await startAttempt(userWithoutAttempt.userId, quiz.slug);
  expect(refused.status).toBe("quiz_closed");

  const resumed = await startAttempt(userInProgress.userId, quiz.slug);
  expect(resumed.status).toBe("resumed");
});

test("an unknown slug returns not_found", async () => {
  const user = await registry.createUser();

  const result = await startAttempt(user.userId, "no-such-quiz-slug-for-this-test");
  expect(result.status).toBe("not_found");
});

/** How long a lock-wait assertion may poll before it fails the test. */
const LOCK_WAIT_POLL_TIMEOUT_MS = 15000;
const LOCK_WAIT_POLL_INTERVAL_MS = 25;

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

/**
 * True once a session in this database is actually blocked by `backendPid`.
 *
 * `pg_blocking_pids(pid)` is PostgreSQL's own answer to "which sessions hold a
 * lock this session is waiting for", so the check is specific to the
 * transaction under test: an unrelated session waiting on some other lock can
 * never produce a false positive. This is event-driven: it polls the database's
 * own activity view rather than sleeping for a fixed time and hoping the lock
 * was taken.
 */
async function isSessionBlockedBy(backendPid: number): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ blocked: boolean }[]>`
    SELECT EXISTS (
      SELECT 1
      FROM pg_stat_activity
      WHERE datname = current_database()
        AND pid <> pg_backend_pid()
        AND ${backendPid}::int = ANY (pg_blocking_pids(pid))
    ) AS "blocked"
  `;
  return rows[0].blocked;
}

async function waitUntilSessionBlockedBy(backendPid: number): Promise<boolean> {
  const deadline = Date.now() + LOCK_WAIT_POLL_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (await isSessionBlockedBy(backendPid)) {
      return true;
    }
    await delay(LOCK_WAIT_POLL_INTERVAL_MS);
  }
  return false;
}

/**
 * Wait for the lock-holding transaction to report its backend PID, but never
 * wait indefinitely: the transaction may fail (or finish) before it signals
 * acquisition, and `lockAcquired` alone would then never resolve. Racing it
 * against the transaction's own settlement turns that into a clear failure.
 */
async function waitForLockAcquired(
  lockAcquired: Promise<number>,
  transaction: Promise<unknown>,
): Promise<number> {
  const outcome = await Promise.race([
    lockAcquired.then((backendPid) => ({ kind: "acquired" as const, backendPid })),
    transaction.then(
      () => ({ kind: "finished" as const }),
      () => ({ kind: "failed" as const }),
    ),
  ]);

  if (outcome.kind === "acquired") {
    return outcome.backendPid;
  }
  if (outcome.kind === "failed") {
    throw new Error(
      "The lock-holding transaction failed before it signalled lock acquisition.",
    );
  }
  throw new Error(
    "The lock-holding transaction finished before it signalled lock acquisition.",
  );
}

/**
 * Two independent signals for coordinating a lock-holding transaction.
 *
 * `lockAcquired` is resolved by `signalLockAcquired(backendPid)` only after the
 * transaction has taken its database lock, and it carries that transaction's own
 * PostgreSQL backend PID so the test can prove *this* transaction is the one
 * blocking the competing operation. `lockRelease` is a *separate* promise the
 * transaction awaits while holding the lock, and only the test resolves it via
 * `releaseLock()`. One promise cannot do both: resolving it would release the
 * transaction immediately, before the competing operation ever tried to lock.
 *
 * Resolving a promise twice is a no-op, so `releaseLock()` is safe to call from
 * a `finally` block after a failed assertion.
 */
function createLockSignals(): {
  readonly lockAcquired: Promise<number>;
  readonly signalLockAcquired: (backendPid: number) => void;
  readonly lockRelease: Promise<void>;
  readonly releaseLock: () => void;
} {
  let signalLockAcquired!: (backendPid: number) => void;
  const lockAcquired = new Promise<number>((resolve) => {
    signalLockAcquired = resolve;
  });

  let releaseLock!: () => void;
  const lockRelease = new Promise<void>((resolve) => {
    releaseLock = resolve;
  });

  return { lockAcquired, signalLockAcquired, lockRelease, releaseLock };
}

/**
 * Attempt creation acquires the Quiz row with `FOR SHARE`, so a content
 * transaction holding `FOR UPDATE` blocks it. When the lock is released, the
 * snapshots must reflect what that transaction committed, and `startedAt` must
 * not predate the release: the timer starts after the lock, not at transaction
 * start.
 */
test("attempt creation waits on a content FOR UPDATE lock and snapshots the committed content", async () => {
  const user = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount: 3, passPercentage: 60 });

  const { lockAcquired, signalLockAcquired, lockRelease, releaseLock } = createLockSignals();

  const contentTransaction = prisma.$transaction(
    async (tx) => {
      // Take the lock exactly as the future content seeder will.
      await tx.$queryRaw`
        SELECT "id" FROM "Quiz" WHERE "id" = ${quiz.quizId}::text FOR UPDATE
      `;

      // The transaction-start clock, captured while the lock is already held.
      const txStartNow = await tx.$queryRaw<{ frozenNow: Date }[]>`
        SELECT now() AS "frozenNow"
      `;

      // Report this transaction's own backend PID so the test can prove that
      // *this* lock-holder is what blocks the competing operation.
      const pidRow = await tx.$queryRaw<{ backendPid: number }[]>`
        SELECT pg_backend_pid() AS "backendPid"
      `;
      signalLockAcquired(pidRow[0].backendPid);
      await lockRelease;

      // Commit a new question and a new pass mark while still holding the lock.
      await tx.question.create({
        data: { quizId: quiz.quizId, position: 4, text: "Content added under the lock." },
      });
      await tx.quiz.update({
        where: { id: quiz.quizId },
        data: { passPercentage: 70 },
      });

      const boundary = await tx.$queryRaw<{ releaseBoundary: Date }[]>`
        SELECT clock_timestamp() AS "releaseBoundary"
      `;

      return { frozenNow: txStartNow[0].frozenNow, releaseBoundary: boundary[0].releaseBoundary };
    },
    { timeout: 20000 },
  );
  // Avoid an unhandled rejection if an assertion fails before this is awaited.
  contentTransaction.catch(() => {});

  let startPromise: Promise<StartAttemptResult> | undefined;

  try {
    // Wait until the content transaction really holds the lock, failing fast if
    // it fails or finishes before signalling.
    const backendPid = await waitForLockAcquired(lockAcquired, contentTransaction);

    startPromise = startAttempt(user.userId, quiz.slug);
    // Avoid an unhandled rejection if an assertion fails before this is awaited.
    startPromise.catch(() => {});

    // Event-driven proof that the start is blocked by this transaction's lock.
    expect(await waitUntilSessionBlockedBy(backendPid)).toBe(true);

    // Nothing may be inserted while the lock is held.
    expect(await countAttempts(user.userId, quiz.quizId)).toBe(0);

    // Release the lock: the transaction inserts the question, raises the pass
    // mark to 70% and commits before startAttempt can proceed.
    releaseLock();

    const committed = await contentTransaction;

    const result = await startPromise;
    expect(result.status).toBe("started");
    if (result.status !== "started") {
      return;
    }
    registry.registerAttempt(result.attemptId);

    const attempt = await prisma.attempt.findUniqueOrThrow({
      where: { id: result.attemptId },
      select: { totalQuestions: true, passPercentage: true, startedAt: true, deadlineAt: true },
    });

    // Snapshots are the committed values, not the pre-lock ones.
    expect(attempt.totalQuestions).toBe(4);
    expect(attempt.passPercentage).toBe(70);

    // The timer began after the lock was released, not at transaction start.
    expect(attempt.startedAt.getTime()).toBeGreaterThanOrEqual(
      committed.releaseBoundary.getTime(),
    );
    expect(attempt.startedAt.getTime()).toBeGreaterThan(committed.frozenNow.getTime());

    // deadlineAt still equals startedAt + timeLimitSeconds, compared in PostgreSQL.
    const interval = await prisma.$queryRaw<{ matches: boolean }[]>`
      SELECT ("Attempt"."deadlineAt" - "Attempt"."startedAt")
             = ("Quiz"."timeLimitSeconds" * interval '1 second') AS "matches"
      FROM "Attempt"
      JOIN "Quiz" ON "Quiz"."id" = "Attempt"."quizId"
      WHERE "Attempt"."id" = ${result.attemptId}
    `;
    expect(interval[0].matches).toBe(true);
  } finally {
    // A failed assertion must never leave the transaction waiting for its
    // timeout, nor a pending start creating an attempt after the test ends.
    releaseLock();
    await contentTransaction.catch(() => {});
    await startPromise?.catch(() => {});
  }
});

/**
 * The INSERT carries its own closure predicate. A quiz that reaches its closing
 * time between the post-lock check and the INSERT must still refuse the attempt.
 *
 * The INSERT is blocked on a table lock so the quiz can close while it waits;
 * the wait is a database-clock deadline, not a fixed sleep.
 */
test("the final INSERT closure gate refuses an attempt when the quiz closes while the insert is blocked", async () => {
  const user = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount: 3, passPercentage: 60 });

  // Close the quiz three seconds from now, on the database clock.
  await prisma.$executeRaw`
    UPDATE "Quiz"
    SET "closesAt" = clock_timestamp() + interval '3 seconds'
    WHERE "id" = ${quiz.quizId}
  `;

  const { lockAcquired, signalLockAcquired, lockRelease, releaseLock } = createLockSignals();

  const tableLock = prisma.$transaction(
    async (tx) => {
      // Blocks INSERT on Attempt, but not SELECT.
      await tx.$queryRaw`LOCK TABLE "Attempt" IN SHARE ROW EXCLUSIVE MODE`;
      // Report this transaction's own backend PID so the test can prove that
      // *this* table lock is what blocks the competing INSERT.
      const pidRow = await tx.$queryRaw<{ backendPid: number }[]>`
        SELECT pg_backend_pid() AS "backendPid"
      `;
      signalLockAcquired(pidRow[0].backendPid);
      await lockRelease;
    },
    { timeout: 20000 },
  );
  // Avoid an unhandled rejection if an assertion fails before this is awaited.
  tableLock.catch(() => {});

  let startPromise: Promise<StartAttemptResult> | undefined;

  try {
    // Wait until the table lock is really held, failing fast if the transaction
    // fails or finishes before signalling.
    const backendPid = await waitForLockAcquired(lockAcquired, tableLock);

    startPromise = startAttempt(user.userId, quiz.slug);
    // Avoid an unhandled rejection if an assertion fails before this is awaited.
    startPromise.catch(() => {});

    // Wait for the start to be blocked by this transaction's table lock, so the
    // early post-lock check has already passed while the quiz is still open.
    expect(await waitUntilSessionBlockedBy(backendPid)).toBe(true);

    // Wait until the quiz has actually closed on the database clock.
    const deadline = Date.now() + LOCK_WAIT_POLL_TIMEOUT_MS;
    let closed = false;
    while (Date.now() < deadline) {
      const rows = await prisma.$queryRaw<{ isClosed: boolean }[]>`
        SELECT (clock_timestamp() >= "closesAt") AS "isClosed"
        FROM "Quiz"
        WHERE "id" = ${quiz.quizId}
      `;
      if (rows[0].isClosed) {
        closed = true;
        break;
      }
      await delay(LOCK_WAIT_POLL_INTERVAL_MS);
    }
    expect(closed).toBe(true);

    // Release the table lock: the INSERT now evaluates its own closure predicate.
    releaseLock();
    await tableLock;

    const result = await startPromise;
    expect(result.status).toBe("quiz_closed");
    expect(await countAttempts(user.userId, quiz.quizId)).toBe(0);
  } finally {
    // A failed assertion must never leave the transaction waiting for its
    // timeout, nor a pending start creating an attempt after the test ends.
    releaseLock();
    await tableLock.catch(() => {});
    await startPromise?.catch(() => {});
  }
});

/**
 * `FOR SHARE` does not serialise attempt creation: two different users starting
 * the same quiz at the same time both get their own attempt.
 */
test("two different users starting the same quiz concurrently both succeed", async () => {
  const first = await registry.createUser();
  const second = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount: 3, passPercentage: 60 });

  const [a, b] = await Promise.all([
    startAttempt(first.userId, quiz.slug),
    startAttempt(second.userId, quiz.slug),
  ]);

  expect(a.status).toBe("started");
  expect(b.status).toBe("started");

  const rows = await prisma.$queryRaw<
    { totalQuestions: number | null; passPercentage: number | null }[]
  >`
    SELECT "totalQuestions", "passPercentage"
    FROM "Attempt"
    WHERE "quizId" = ${quiz.quizId}
  `;
  expect(rows).toHaveLength(2);
  for (const row of rows) {
    expect(row.totalQuestions).toBe(3);
    expect(row.passPercentage).toBe(60);
  }
});

test("simultaneous starts by one user produce one attempt carrying the snapshots", async () => {
  const user = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount: 3, passPercentage: 60 });

  const results = await Promise.all(
    Array.from({ length: 5 }, () => startAttempt(user.userId, quiz.slug)),
  );

  expect(results.filter((result) => result.status === "started")).toHaveLength(1);
  expect(results.filter((result) => result.status === "resumed")).toHaveLength(4);

  const rows = await prisma.$queryRaw<
    { totalQuestions: number | null; passPercentage: number | null }[]
  >`
    SELECT "totalQuestions", "passPercentage"
    FROM "Attempt"
    WHERE "userId" = ${user.userId} AND "quizId" = ${quiz.quizId}
  `;
  expect(rows).toHaveLength(1);
  expect(rows[0].totalQuestions).toBe(3);
  expect(rows[0].passPercentage).toBe(60);
});

/**
 * The early post-lock closure check: a quiz closed inside a lock-holding
 * transaction makes the waiting start return quiz_closed with no attempt row.
 */
test("a quiz closed during a lock wait refuses the waiting start", async () => {
  const user = await registry.createUser();
  const quiz = await registry.createQuiz({ questionCount: 3, passPercentage: 60 });

  const { lockAcquired, signalLockAcquired, lockRelease, releaseLock } = createLockSignals();

  const contentTransaction = prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`
        SELECT "id" FROM "Quiz" WHERE "id" = ${quiz.quizId}::text FOR UPDATE
      `;
      // Report this transaction's own backend PID so the test can prove that
      // *this* row lock is what blocks the competing operation.
      const pidRow = await tx.$queryRaw<{ backendPid: number }[]>`
        SELECT pg_backend_pid() AS "backendPid"
      `;
      signalLockAcquired(pidRow[0].backendPid);
      await lockRelease;

      // Close the quiz while still holding the lock.
      await tx.$executeRaw`
        UPDATE "Quiz"
        SET "closesAt" = clock_timestamp() - interval '1 second'
        WHERE "id" = ${quiz.quizId}
      `;
    },
    { timeout: 20000 },
  );
  // Avoid an unhandled rejection if an assertion fails before this is awaited.
  contentTransaction.catch(() => {});

  let startPromise: Promise<StartAttemptResult> | undefined;

  try {
    // Wait until the row lock is really held, failing fast if the transaction
    // fails or finishes before signalling.
    const backendPid = await waitForLockAcquired(lockAcquired, contentTransaction);

    startPromise = startAttempt(user.userId, quiz.slug);
    // Avoid an unhandled rejection if an assertion fails before this is awaited.
    startPromise.catch(() => {});

    // Confirm the competing operation is blocked by this transaction's row lock
    // before the transaction closes the quiz and commits.
    expect(await waitUntilSessionBlockedBy(backendPid)).toBe(true);

    releaseLock();
    await contentTransaction;

    const result = await startPromise;
    expect(result.status).toBe("quiz_closed");
    expect(await countAttempts(user.userId, quiz.quizId)).toBe(0);
  } finally {
    // A failed assertion must never leave the transaction waiting for its
    // timeout, nor a pending start creating an attempt after the test ends.
    releaseLock();
    await contentTransaction.catch(() => {});
    await startPromise?.catch(() => {});
  }
});

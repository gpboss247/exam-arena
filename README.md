# Exam Arena

## 1. Project summary

Exam Arena is a timed-quiz practice platform for students practising for a timed
test. Online quizzes are easy to cheat and results are hard to share fairly, so
every quiz has a fixed number of questions and a time limit, each student gets one
attempt, the server alone calculates the score, correct answers stay hidden until
the quiz closes, and a finished result can be shared through a public link that
opens without signing in.

- **Live demo (Production):** https://exam-arena-lime.vercel.app — the Vercel deployment, which is managed outside this repository. It does not include the local P1 changes in this working tree, which are uncommitted and not deployed.
- **Demo video:** `<add the demo video link here>` — placeholder, not yet recorded

## 2. Core journey and screens

1. Open a quiz and see the rules and time limit.
2. Answer the questions against a visible timer.
3. Submit.
4. See your score and a share card.

Routes and screens (SPEC.md section 4):

| Route | What it shows |
|-------|---------------|
| `/` | Quiz lobby: every quiz with its state (Available, Completed, In progress, Closed) |
| `/quizzes/[slug]` | Quiz overview: rules, time limit, Start Quiz |
| `/quizzes/[slug]/attempt` | Active quiz: timer, progress, answers, submit confirmation |
| `/quizzes/[slug]/result` | Own result: score, duration, share link, Review answers once the quiz is closed |
| `/quizzes/[slug]/review` | Answer review, only after the quiz closes and only for a submitted attempt |
| `/r/[token]` | Public share card, no sign-in |
| `/results` | My Results: own submitted attempts |
| `/sign-in`, `/sign-up` | Email and password authentication |
| `/api/health` | Keep-alive health check for the scheduled request |
| refusal states | Second attempt blocked (screen 07) and Time expired (screen 08) |
| protected pages when signed out | Sign-in required (screen 10) |

## 3. Requirements traceability

Each requirement in `PROJECT_BRIEF.md` is enforced on the server and in the
database, never trusted from the browser. The table below was checked against the
code and the test suite in this repository. A row marked **GAP** has something not
covered by an automated test or not yet available; the gaps are listed again after
the table.

| Requirement | Enforced where (file, function, database rule) | Automated tests (file — exact test title) | How to see it in the app | GAP |
|---|---|---|---|---|
| **R1** Fixed number of questions and a time limit | Seed sets 10 questions per quiz and `timeLimitSeconds` 900 / 720 (`prisma/seed.ts`, SPEC D1/D2). `src/server/attempts.ts` `insertAttempt`: `deadlineAt = now() + "Quiz"."timeLimitSeconds" * interval '1 second'`; `getExamData` returns `secondsRemaining`. `src/server/quizzes.ts` `QUIZ_COLUMNS`, `formatTimeLimit`. `scripts/db-check.ts` checks 10 questions per quiz | `tests/attempts.test.ts` — `deadlineAt minus startedAt equals the quiz time limit, compared in PostgreSQL` | Lobby card "10 questions" and "15 min time limit"; overview "Total Scope 10 Questions", "Time Duration 15 min limit"; countdown on the attempt screen | **GAP:** the fixed 10-question count is supported only by seed data and the manual `npm.cmd run db:check` script; there is no database constraint and no automated test for it. The time limit is enforced and tested |
| **R2** One attempt per person per quiz | `prisma/schema.prisma` `Attempt @@unique([userId, quizId])`; migration `prisma/migrations/20261128120907_init/migration.sql` line 105 `CREATE UNIQUE INDEX "Attempt_userId_quizId_key"`. `attempts.ts` `insertAttempt` `ON CONFLICT ("userId","quizId") DO NOTHING`; `startAttempt` returns `already_used` for a submitted or expired attempt; `src/server/attempt-actions.ts` `startQuiz` | `tests/attempts.test.ts` — `a second start after a submitted attempt is refused and only one row exists`; `a second start after the deadline passed is refused and still leaves one row`; `five simultaneous starts create exactly one attempt`. `tests/refusals.test.ts` — `a second attempt is refused with a clear sentence` | Start, submit, return to the overview: the button is "View Result"; opening `/quizzes/<slug>/attempt` shows screen 07 | No |
| **R3** Answers sent after time is up are refused | `src/server/submissions.ts` `submitAttempt`: pre-check `findAttemptContext` (`clock_timestamp() > "Attempt"."deadlineAt" AS "deadlinePassed"`) returns `deadline_passed`; the authoritative `UPDATE` requires `a."submittedAt" IS NULL AND clock_timestamp() <= a."deadlineAt"`; no grace period; `submit-actions.ts` maps `deadline_passed` | `tests/submissions.test.ts` — `a late submit is refused, stores nothing, and keeps the attempt used`. `tests/refusals.test.ts` — `a late submit is refused with a clear sentence` | Let the timer run out (the client submits 8 seconds early) or submit after the deadline: screen 08 Time expired | No |
| **R4** Score worked out on the server, never trusted from the browser | `submissions.ts` `buildScoreExpression` inside the `UPDATE` (`COUNT(DISTINCT q."id")`, `o."isCorrect" = true`, tuple `IN`); `validateAnswers` and the zod `answerItemSchema` strip unknown keys; no client score is read; `submitQuiz` returns only status and slug; the result page reads the stored score with `getAttemptResult` | `tests/submissions.test.ts` — `a valid submit stores the server-computed score and the answers`; `client-supplied score fields are stripped and cannot change the score`; `an object envelope instead of an array is rejected and stores nothing`; `two simultaneous submits: exactly one is accepted and the score is stored once` | Result page "Server-Calculated Score"; share card "Verified server score". **P1 (authored locally; database migration not applied, tests not yet run, not deployed):** `Attempt.totalQuestions` and `Attempt.passPercentage` are snapshotted at attempt creation under a `FOR SHARE` lock on the `Quiz` row; `src/server/results.ts` `evaluateResult` derives percentage, incorrect, unanswered and pass/fail from those stored integers with exact integer arithmetic (no rounded display value decides the outcome), and `getAttemptResult` returns stored facts only. **P1 tests (authored locally, not yet run):** `tests/results-format.test.ts` (60% on 15 questions: 9 passes, 8 fails; floored percentage; `not_recorded`, `not_set`, `not_applicable`); `tests/results.test.ts` — `a 15-question quiz with a 60% pass mark: 9 correct passes and 8 correct fails`; `both snapshots are written at attempt creation and a later quiz change does not alter them`; `a zero-question attempt produces no percentage and no pass/fail, and keeps its score` | No |
| **R5** Correct answers stay hidden until the quiz closes | `src/server/answer-review.ts` `getAnswerReview`: `AND now() >= qz."closesAt"` (line 120). No other query selects `isCorrect` except the score expression in `submissions.ts`. `getExamData` and `quizzes.ts` select explicit fields only. The result page shows "Review answers" only when `isClosed` | `tests/answer-review.test.ts` — `before the quiz closes the review is not_available with only a status key`; `after closeQuiz the review is available with the stored score and the answer key`; `reopening the quiz makes the review unavailable again`. `tests/submissions.test.ts` — `no returned object exposes correctness information`. `tests/results.test.ts` — `no result object exposes correctness information`. `tests/refusals.test.ts` — `the answer review is refused before the quiz closes with a clear sentence` | On an open quiz there is no Review button and `/quizzes/<slug>/review` shows the notice; `npm.cmd run quiz:close -- <slug>` makes the review available; `quiz:reopen` makes it unavailable again | No. **P1 (authored locally; database migration not applied, tests not yet run, not deployed):** `q."explanation"` is selected only by the authorized `getAnswerReview` query; `tests/explanation-gating.test.ts` guards that no other module, page or component mentions it, and `tests/answer-review.test.ts` proves no explanation reaches the caller before close |
| **R6** The share card link opens for someone who is not signed in | `src/app/r/[token]/page.tsx` never calls `getCurrentUser`, `cookies()` or `headers()`; `src/server/shared-results.ts` `getSharedResult` binds the token as a parameter, requires `submittedAt IS NOT NULL` and returns five fields only; `isValidShareToken` rejects malformed tokens before any query | `tests/shared-results.test.ts` — `getSharedResult returns the five public fields after a valid submit`; `the shared result exposes exactly five keys and no identifier or content`; `no key in the shared result mentions correctness, email, answers or an id`; `an unknown but well-formed token returns null`; `malformed tokens return null and are rejected before any database access`; `a token returns the display name of its own user, and an in-progress attempt has none`; `isValidShareToken accepts a generated token and rejects the malformed inputs` | Open `/r/<token>` in a private window | **GAP:** the anonymous data is tested and the route is session-free by code inspection, but no automated route test opens it with no session |
| **Rule that can break** — a second attempt or a late submit | The unique index on `("userId", "quizId")`; the atomic start `INSERT … SELECT … FROM "Quiz" … WHERE … AND clock_timestamp() < q."closesAt" ON CONFLICT ("userId","quizId") DO NOTHING` (`attempts.ts`, under a `FOR SHARE` lock taken before the snapshot reads); the atomic submit gate `UPDATE "Attempt" … WHERE a."submittedAt" IS NULL AND clock_timestamp() <= a."deadlineAt"` inside `prisma.$transaction` (`submissions.ts`) | `tests/attempts.test.ts` — `a second start after a submitted attempt is refused and only one row exists`; `five simultaneous starts create exactly one attempt`; `a second start after the deadline passed is refused and still leaves one row`. `tests/submissions.test.ts` — `a late submit is refused, stores nothing, and keeps the attempt used`; `two simultaneous submits: exactly one is accepted and the score is stored once`. `tests/refusals.test.ts` — `a second attempt is refused with a clear sentence`; `a late submit is refused with a clear sentence` | Screens 07 and 08 | No |
| **Done when** — a test shows a second attempt and a late submit are both refused with a clear sentence | The sentences come from one module, `src/server/refusals.ts`, used by the two refusal screens and the overview notice | `tests/refusals.test.ts` — `a second attempt is refused with a clear sentence`; `a late submit is refused with a clear sentence`; `every refusal sentence is a complete sentence without identifiers` | Screens 07 and 08 show the sentences | No (closed by the refusal tests) |
| **Done when** — the share card opens in a private window | Same as R6 | None: no browser test framework is installed | Open `/r/<token>` in a private window | **GAP:** manual check only |
| **Done when** — live address works; README lists the demo accounts and how to run the tests | Deployment is not part of this repository. The Production site is https://exam-arena-lime.vercel.app (section 10); this README lists the demo accounts (section 8) and how to run the tests (section 7) | None (documentation) | Visit the Production deployment; read this README | **GAP:** the Production address is recorded above, but the live-address check has not been re-verified from this repository, and the demo video is still missing. The local P1 changes are not deployed |
| **Done when** — 3 to 4 minute demo video | Not a repository artifact | None | The "Demo video" placeholder at the top | **GAP:** external deliverable, not yet recorded |

Remaining gaps, unchanged by the refusal work:

1. R1: the fixed 10-question count has no database constraint and no automated test.
2. R6: no automated route test proves the private-window, no-session behaviour.
3. SPEC section 6 test 9: signed-out start and submit are refused by the Server
   Actions (`attempt-actions.ts`, `submit-actions.ts`) and the pages show the
   sign-in screen, but no automated test covers the Server Actions.
4. Done when 2: the private-window share check is manual.
5. Done when 3: the Production address is https://exam-arena-lime.vercel.app (section 10); the live-address check has not been re-verified from this repository.
6. Done when 4: the demo video is not yet recorded.

## 4. How the rule that can break is protected

A second attempt or a late submit is the rule the database must protect when two
people act at once or a request repeats. It is protected in four layers.

**The database constraint.** `Attempt` has a unique index on `("userId", "quizId")`.
Two rows for the same student and quiz cannot exist, whatever the application does.

**The atomic start.** Starting a quiz is one `INSERT … SELECT` statement that copies
the quiz id and computes `startedAt = now()` and
`deadlineAt = now() + timeLimitSeconds` in the same statement, and only inserts when
`now() < "closesAt"`. `ON CONFLICT ("userId", "quizId") DO NOTHING` turns a double
click or two simultaneous starts into one attempt; the loser reads the existing row
and resumes it. No attempt is created while rendering a page: the only entry point
is the `startQuiz` Server Action, which is a POST.

**The single atomic submit.** Submitting is one `UPDATE "Attempt"` inside a
transaction. Its `WHERE` clause carries every condition: the user, the quiz,
`a."submittedAt" IS NULL` (not yet submitted) and
`clock_timestamp() <= a."deadlineAt"` (before the deadline). The score is computed
in that same statement from the submitted option and question pairs, and the answer
rows are inserted in the same transaction only after the `UPDATE` matched a row. A
second simultaneous submit waits on the row lock, re-evaluates the predicate once
the first commits, matches no row and is refused. A late submit stores no score and
still counts as the student's one attempt.

**`clock_timestamp()`, not `now()`.** Inside a transaction PostgreSQL freezes
`now()` at the start of the transaction, so a deadline that passes mid-transaction
would not be seen. `clock_timestamp()` is the real time at that statement.

**Why the browser timer is not authoritative.** The timer is cosmetic. The server
sends `secondsRemaining` when the page loads, the client anchors a deadline and
recomputes the remaining time from the wall clock on every tick and when the tab
becomes visible again. Changing the device clock can only change the displayed
time. The server adds no grace period and alone decides whether a submission is
accepted. Because a request needs time to reach the server, the client submits
automatically when the displayed time reaches `AUTO_SUBMIT_LEAD_SECONDS` (8
seconds, in `src/components/ExamScreen.tsx`) and locks the answers from that
moment. That is a user-experience measure so a submission sent just before the
deadline can arrive in time; it is not the enforcement.

## 5. Architecture

**Stack**

- Next.js 16 (App Router, TypeScript, `src/` directory) with Cache Components enabled
- Tailwind CSS v4 (design tokens live in `src/app/globals.css`)
- Sora (headings) and Inter (body) loaded with `next/font`
- PostgreSQL on Supabase
- Prisma 7.10.1 with the `@prisma/adapter-pg` driver adapter
- Vitest 5.1.2 for the tests

**Folder layout**

| Path | What lives there |
|------|------------------|
| `src/app/` | Routes: pages, layouts, the `/api/health` Route Handler |
| `src/components/` | Shared UI components (`Header`, `Button`, `Badge`, `ExamScreen`, the refusal screens) |
| `src/server/` | Server logic: attempts, submissions, results, review, share results, quiz admin, auth, `db.ts`, `pg-options.ts`, `health.ts`, `refusals.ts` |
| `src/server/auth/` | Sign-in, sign-up, sessions, the session cookie |
| `src/generated/prisma/` | Generated Prisma Client (not edited by hand) |
| `prisma/` | Schema, migrations and `seed.ts` |
| `scripts/` | Command-line helpers (`db-check.ts`, `quiz-close.ts`, `quiz-reopen.ts`, `check-db-env.mjs`) |
| `tests/` | Vitest suites, `tests/setup.ts`, `tests/env-guard.ts`, `tests/helpers/fixtures.ts` |
| `design/` | Mockups and the design system (references only) |

**Plain modules versus Server Actions.** All the rules live in plain modules under
`src/server/` (`attempts.ts`, `submissions.ts`, `answer-review.ts`, `results.ts`,
`shared-results.ts`, `quizzes.ts`, `quiz-admin.ts`, `refusals.ts`, `health.ts`).
They import no Next.js request APIs and no `"use server"`, so the tests call them
directly. The thin Server Actions (`attempt-actions.ts`, `submit-actions.ts`,
`auth/actions.ts`) validate their own input, check the signed-in user and then call
one of those functions; that is the only way a browser can start or submit an
attempt. `quiz-admin.ts` is called only by the command-line scripts and the tests;
no page, component or action imports it (a test checks this).

**TLS.** `src/server/pg-options.ts` embeds Supabase's public root CA and verifies the
pooler certificate and hostname (`rejectUnauthorized: true`). If Supabase rotates
its certificate, replace the embedded constant with the CA downloaded from the
Supabase dashboard (Database settings → SSL configuration).

**Database client.** `src/server/db.ts` builds the one application Prisma client.
The optional `DATABASE_POOL_MAX` variable (a whole number from 1 to 10, default 10)
limits the connections each serverless instance opens through the shared Supabase
pooler, and `connectionTimeoutMillis` is 15 seconds.

**Environment variables.** `DATABASE_URL` is the database the app uses,
`DATABASE_URL_TEST` is the separate test database, and `DATABASE_POOL_MAX` is
optional. Copy `.env.example` to `.env` and fill in the first two; never commit
`.env`.

## 6. Running locally

Prerequisites: **Node 24** (pinned in `package.json` as `"node": "24.x"`) and npm.
Commands below use PowerShell and `npm.cmd`.

```powershell
npm.cmd install
Copy-Item .env.example .env   # fill in DATABASE_URL and DATABASE_URL_TEST
npm.cmd run db:migrate        # first time only: applies migrations to the development database
npm.cmd run db:seed           # first time only: loads the demo data
npm.cmd run dev
```

Open http://localhost:3000.

| Command | What it does |
|---------|--------------|
| `npm.cmd run dev` | Start the dev server |
| `npm.cmd run build` | Production build (also type-checks) |
| `npm.cmd run lint` | ESLint |
| `npm.cmd run db:generate` | Generate Prisma Client |
| `npm.cmd run db:migrate` | Apply migrations to the development database |
| `npm.cmd run db:migrate:test` | Apply migrations to the test database (no seed) |
| `npm.cmd run db:seed` | Seed the development database (safe to re-run) |
| `npm.cmd run db:check` | Verify seeded counts and question integrity |
| `npm.cmd run quiz:close` | Close a quiz for everyone (demo helper) |
| `npm.cmd run quiz:reopen` | Reopen a quiz: `closesAt` becomes 365 days ahead (demo helper) |

Prisma Client is generated automatically by the `postinstall` script. Every Prisma
command needs `--config prisma7.config.ts` (or `prisma7.test.config.ts` for the test
database); the npm scripts above already include it.

**P1 migration (authored locally; not yet applied to any database).** The additive P1
migration (`prisma/migrations/20261221090000_p1_pass_marks_snapshots_explanations`) has
been authored in this working tree but has **not** been applied to any database: the
Development, Test and Production databases are unchanged by it. When the owner
authorises the migration, the intended command is
`npx prisma migrate deploy --config prisma7.config.ts` (with the test and production
configs for those databases) rather than the generic `db:migrate` command, which is
unchanged. It is atomic (`BEGIN; … COMMIT;`), adds four nullable columns and three
CHECK constraints, and sets `passPercentage = 60` for the two existing initial quiz
slugs only where the value is `NULL`. No historical `Attempt` row is backfilled.
PostgreSQL validates existing rows when a CHECK constraint is added, so run it outside
a busy window. Before running it, verify the migration history and the actual schema
read-only, and stop on any unexpected state. Database-backed tests and runtime
verification of P1 are still pending.

## 7. Tests

Run the suite with:

```powershell
npm.cmd test
```

- The last complete run on this repository: **14 test files, 125 tests, all passing**
  (`vitest run`; the run takes a few minutes because it talks to a remote database).
- Database tests use only `DATABASE_URL_TEST`. `tests/setup.ts` is the only module
  that selects the database: it validates the two URLs, then replaces `DATABASE_URL`
  with the test URL before any Prisma client is imported.
- The guard (`tests/env-guard.ts`) rejects a test URL that points at the same
  underlying database. That includes two Supabase connection URLs identifying the
  same project (even through different hosts, ports or pooler usernames), two
  ordinary PostgreSQL URLs with the same host and database name, and any Supabase
  endpoint whose project cannot be identified safely.
- Fixtures (`tests/helpers/fixtures.ts`) create their own rows with unique suffixes
  and are removed using registered IDs plus parent-scoped discovery, so a partially
  created fixture is still cleaned up.
- The TEST database must already have its migrations applied:

  ```powershell
  npm.cmd run db:migrate:test
  ```

- Tests do not run migrations and do not seed the database.
- Test files run one at a time (`fileParallelism: false`) and in isolation
  (`isolate: true`) because they share one test database.
- Test files: `answer-review`, `attempts`, `contrast`, `env-guard`, `explanation-gating`,
  `health`, `quiz-admin`, `quiz-format`, `quizzes`, `refusals`, `results`,
  `results-format`, `security-headers`, `shared-results`, `submissions` (all under
  `tests/`).
- **P1 test additions (authored locally; not yet run against a database, not committed,
  not deployed):** the pure `evaluateResult` cases (in `results-format`), snapshot and
  historical-state database tests (`results`), legacy-`total` share-card tests
  (`shared-results`), explanation and `questionCount` review tests (`answer-review`),
  the source-level explanation guard (`explanation-gating`), and the locking, timestamp
  and final-closure-gate concurrency tests (`attempts`). The concurrency tests are
  event-driven: they use `pg_stat_activity` together with PostgreSQL's
  `pg_blocking_pids()` to verify that the competing session is blocked by the specific
  lock-holding transaction, and they poll the database clock for the deadline
  condition. They do not use fixed sleeps.
- `security-headers` reads `next.config.ts` only (no database, no server): it checks
  the configured header names and values and the share-card override order.

## 8. Demo accounts

These are **demonstration accounts only**, created by `prisma/seed.ts` with a shared
demonstration password. They are not real people's accounts. Sign in with any of
these 15 emails:

- `onaimor.gift@examarena.test`
- `amara.okoye@examarena.test`
- `daniel.mensah@examarena.test`
- `priya.raghavan@examarena.test`
- `lucas.ferreira@examarena.test`
- `mei.chen@examarena.test`
- `tomas.novak@examarena.test`
- `zainab.bello@examarena.test`
- `elliot.whitfield@examarena.test`
- `sofia.marchetti@examarena.test`
- `kofi.asante@examarena.test`
- `hannah.lindqvist@examarena.test`
- `rahul.iyer@examarena.test`
- `camila.duarte@examarena.test`
- `noah.brennan@examarena.test`

Shared demonstration password: `ArenaDemo2026!`

## 9. Demo: closing and reopening a quiz

Correct answers stay hidden until a quiz closes (brief R5). Two command-line
helpers let you close and reopen a quiz for the demo video. Pass the quiz slug as
the argument:

```powershell
npm.cmd run quiz:close -- web-development-fundamentals
npm.cmd run quiz:reopen -- web-development-fundamentals
```

- `quiz:close` sets `closesAt` to now, so the quiz is closed.
- `quiz:reopen` sets `closesAt` to 365 days ahead, so the quiz is open again.

Each command prints the slug, the new `closesAt` (ISO string) and `isClosed`, then
exits with code `0`. A missing or malformed slug prints a usage line and exits
with code `1`; an unknown slug prints `No quiz with that slug.` and exits with
code `1`. Neither case writes to the database.

What closure does:

- It applies to **every student**, not just to you.
- A closed quiz **refuses new attempts** but still lets a student who already has
  an attempt in progress finish and submit before their own deadline (SPEC D6, D8).
- Students with a **submitted** attempt can open their answer review at
  `/quizzes/<slug>/review` once the quiz is closed.
- Reopening makes the answer review **unavailable again** until the quiz is
  closed once more.

The commands act on whichever database `DATABASE_URL` points to, which is the
development database from `.env` by default. Check which database is selected
before running them: a real deployment's quizzes are changed just as easily as
local ones.

Demo flow: take the quiz, run `quiz:close`, open the answer review, then run
`quiz:reopen`.

## 10. Deployment

The Production site is **https://exam-arena-lime.vercel.app**. Vercel deployment is
managed outside this repository, so nothing in this working tree is deployed by these
notes. The local P1 changes are uncommitted and are **not** part of the Production
deployment. The notes below describe the intended setup.

- **Vercel** hosts the Next.js app. Node is pinned to `24.x` in `package.json`
  (`engines.node`) so the build uses the runtime the project was built and tested
  on.
- **Environment variables (names only, set in the Vercel project settings):**
  - `DATABASE_URL` — the Supabase **transaction pooler** connection address for the
    deployed database.
  - `DATABASE_POOL_MAX` — a small value such as `3`, so each serverless instance
    opens only a few connections through the shared pooler.
  - No value is stored in this repository.
- **Migrations and seed are run from a developer machine**, using the **session
  pooler** address, and never during the Vercel build. `npm.cmd run db:migrate`
  and `npm.cmd run db:seed` are the commands; the Vercel build only runs
  `next build` (and `postinstall` generates the Prisma Client).
- **Function region:** choose the Vercel function region closest to the database
  region, so every query makes a short round trip.
- **Daily health check (`vercel.json`).** The repository contains one cron entry,
  path `/api/health`, schedule `0 6 * * *` (once a day, which fits Vercel Hobby).
  `/api/health` runs `SELECT count(*)::int AS "quizCount" FROM "Quiz"` at request
  time and returns only `{ "ok": true }` (200) or `{ "ok": false }` (503), with
  `Cache-Control: no-store`. **This is intended configuration only:** the cron has
  not been verified from this repository. Vercel currently
  treats Cron Jobs as a legacy feature and points new scheduled work towards Vercel
  Schedules; confirm which scheduling mechanism is available on the plan before
  relying on this entry in production. The `vercel.json` file was kept as specified
  for this phase and was not switched to Vercel Schedules.
- **Why a keep-alive request exists:** free Supabase projects can pause after a
  seven-day period of low activity, which would take the live site down. A few real
  database requests per day are usually enough to avoid a pause, but this is not
  guaranteed, and a single daily health-check request is not a reliable guarantee.
  Paid Supabase projects are not automatically paused for inactivity.
- **Security headers (`next.config.ts`).** Every response gets
  `Strict-Transport-Security: max-age=63072000; includeSubDomains` (no `preload`),
  `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin`,
  `Permissions-Policy: camera=(), microphone=(), geolocation=(), browsing-topics=()`
  and `X-Frame-Options: DENY`, and `poweredByHeader: false` removes `X-Powered-By`.
  The public share card overrides `Referrer-Policy` to `no-referrer` because its
  share token is in the URL path: Next.js applies every matching rule and the last
  rule wins for a repeated header key, so the `/r/:path*` rule is listed after the
  global `/:path*` rule. The page's own `metadata.referrer` stays as it was.
  `tests/security-headers.test.ts` checks the values and the rule order.
- **Sign-in / sign-up abuse protection is a future manual Vercel WAF configuration.**
  It is **not yet configured**, and no application-level rate limiter exists. When
  the project is on Vercel, create one combined rate-limiting rule in the dashboard
  (Project → Firewall → Configure → + New Rule): `(Request Path = /sign-in OR
  Request Path = /sign-up) AND (Method = POST)`. Next.js Server Actions post to the
  current page path, so those two paths are the targets. Do **not** include
  `/api/health`: it matches neither path, and the daily cron must never be limited.
  Use the `IP` counting key with `Fixed Window` (the only algorithm on Hobby) and a
  generous threshold — for example 60–100 requests per 60 seconds — because a whole
  school or campus can share one IP address; a tight limit would lock out a class.
  Vercel counts per region, so one IP reaching several regions can exceed the
  configured limit in a single region. Start with the `Log` action (no blocking),
  review real traffic in the Firewall overview, and only then switch to the default
  `Too Many Requests (429)` action. Publishing a firewall change applies it to the
  production deployment, so enforce it only after the rule has been reviewed in Log
  mode. Hobby allows one WAF rate-limiting rule per project, so one combined rule is
  the right shape. Actual enforcement and testing must happen after a Vercel
  deployment exists.

## 11. Decisions and trade-offs

- **One attempt is consumed at start.** Starting a quiz creates the attempt, so a
  student cannot start, look at the questions and start again. Closing the browser
  does not pause the timer.
- **A late submit consumes the attempt.** A submission after the deadline is
  refused, stores no score, and the attempt still counts as the student's one
  attempt (SPEC D6).
- **The client submits 8 seconds early.** The browser timer is cosmetic; the client
  sends the submission automatically at `AUTO_SUBMIT_LEAD_SECONDS` (8 seconds) so
  the request can arrive before the database deadline. The server adds no grace
  period.
- **Share links are public by design.** Anyone with the token sees only the display
  name, quiz title, score, question count and completion date. The page is marked
  `noindex`, has no per-result metadata, and unknown or malformed tokens show the
  not-found page.
- **Correct answers reach the browser only through the gated review query.** No
  other query selects `isCorrect`, and the review query returns no rows until
  `now() >= closesAt`.

## 12. Known limitations

- No rate limiting or account lockout on sign-in or sign-up. The planned Vercel WAF
  rule (section 10) has not been configured; it is a manual step after a deployment
  exists.
- **No Content-Security-Policy header.** CSP is deferred as a later hardening item.
  Next.js injects inline scripts (the RSC streaming payload and Server Action
  references) and the app uses inline `style` attributes, so a real CSP needs a
  nonce or hash policy with `'strict-dynamic'`. Nonces must be generated per request
  in a proxy (`src/proxy.ts`) and require dynamic rendering for every page, while the
  Next.js guide states that Partial Prerendering is incompatible with nonce-based CSP;
  this app has `cacheComponents: true` and `partialPrefetching: true` enabled. It
  therefore needs separate preview testing and was not added in this phase.
- **P1 result limitations (P1 is authored locally only: the migration is not applied to
  any database, the database-backed tests have not been run, and the changes are
  uncommitted and undeployed).** Historical attempts created before the P1 migration have
  no recorded `totalQuestions` or `passPercentage`; they render as `not_recorded` (score
  alone, no percentage, no unanswered count, no pass/fail) and are never backfilled.
  `Question.explanation` is `NULL` for every existing question until the P3 catalogue
  supplies explanations, so the review shows no explanation panel yet. The pass mark is
  60% for the six initial quizzes and is configurable per quiz; a quiz with no pass mark
  renders as `not_set`.
- No email verification.
- No password reset.
- Stretch items S1 (detect and log tab switching) and S2 (a score card image people
  can post) are not implemented.
- **Dependency advisories remediated with npm `overrides`.** Two transitive
  dependencies are pinned in `package.json`:
  - `cross-spawn` → `7.1.2`, on the paths `eslint@9.39.5 → cross-spawn` and
    `prisma@7.10.1 → @prisma/dev@0.24.17 → foreground-child@3.3.1 → cross-spawn`.
    This addresses GHSA-ghv9-86vm-4v8m (CVE-2026-137199, Critical, patched in
    7.1.0), GHSA-m6qr-m48x-3xhh (CVE-2026-137198, High, patched in 7.1.0) and
    GHSA-w3gc-668g-rf8f (CVE-2026-137197, High, patched in 7.1.1).
  - `effect` → `3.22.6`, on the path `prisma@7.10.1 → @prisma/config@7.10.1 →
    effect`. The override is needed because `@prisma/config@7.10.1` pins `effect`
    to exactly `3.20.0`. This addresses GHSA-7589-6fvf-x4pw (CVE-2026-121707), a
    ReDoS that the GitHub Advisory Database rates **High** and the upstream Effect
    advisory rates **Moderate**, patched in 3.22.1. `effect` remains a Prisma CLI
    / development-tooling dependency, not a dependency the deployed application
    uses to serve requests.
  Prisma stays at 7.10.1, and `prisma validate` and `prisma generate` were
  verified with the overridden `effect`.
- **December 2026 Next.js security remediation (Phase 11-3).** The December 15,
  2026 Next.js security release patched eight advisories in `next@16.5.2`. This
  repository was upgraded to `next@16.5.3` and `eslint-config-next@16.5.3`
  (16.5.3 was released on December 17, 2026 and is the latest stable 16.x release;
  it is a descendant of 16.5.2 and therefore contains all eight fixes). `react`
  and `react-dom` stay at `19.3.0`, Node stays at `24.x`, and the `cross-spawn`
  and `effect` overrides above are unchanged. The eight official Next.js
  advisories, all patched in 16.5.2:
  - GHSA-4f2j-f7g9-g3gf (CVE-2026-154798, High) — platform credential disclosure
    via Server Action redirect chains.
  - GHSA-rq6j-fh97-5944 (CVE-2026-154808, High) — unsafe `distDir` exposes
    private build artifacts and Server Action encryption keys.
  - GHSA-v7pf-f7p7-pj9g (CVE-2026-154810, Moderate) — cross-site scripting via
    cross-origin link prefetch in the App Router.
  - GHSA-v3w4-h9c5-whmh (CVE-2026-154809, Moderate) — authorization bypass in
    middleware (proxy) via duplicate query parameters.
  - GHSA-7v27-pfr2-q832 (CVE-2026-154799, High) — denial of service in
    self-hosted image optimization (PNG).
  - GHSA-8887-pcm3-cj28 (CVE-2026-154800, High) — denial of service in image
    optimization via a crafted TIFF image.
  - GHSA-88fg-wmqf-r2vf (CVE-2026-154801, High) — unauthenticated denial of
    service in automatic HEAD handling of streaming Route Handlers.
  - GHSA-ccxq-p9j9-rxm5 (CVE-2026-154807, Moderate) — Turbopack font fetching
    trusts compromised certificate authorities.
  The upgrade adds one new transitive dependency, `@next/safe-image-optimization`
  `0.0.5` (exact pin, pulled in by `next`), a safer image optimization library
  built on memory-safe Rust decoders with per-platform optional binaries; it runs
  no install script and needs no `allowScripts` entry. `sharp` moves 0.35.5 →
  0.35.6, `@swc/helpers` 0.5.23 → 0.5.24 and `@next/env` 16.4.6 → 16.5.3 with the
  rest of the `next` packages. **Exposure note:** the Turbopack font-certificate
  condition does exist in this application — `src/app/layout.tsx` loads Sora and
  Inter through `next/font/google` and the project builds with Turbopack
  (`next.config.ts`), so the build fetches Google Fonts through the path that
  advisory addresses. No `distDir`, no middleware/proxy, no `next/image` usage and
  no streaming Route Handler are present, so the other conditions were not met.
  `npm audit --omit=dev` reports 0 vulnerabilities after the upgrade; `npm audit`
  still reports the single Low `minimatch` advisory listed next, which is separate
  from these eight fixes.
- **Remaining advisory (accepted, outside this task's scope).** `npm audit` still
  reports one Low advisory: GHSA-3924-r96c-gp9w (CVE-2026-141514) in
  `minimatch@11.0.9`, reached through `eslint-config-next@16.5.3 →
  typescript-eslint@8.74.0 → @typescript-eslint/typescript-estree@8.74.0 →
  minimatch` (patched in 11.0.10). It is development-only; `npm audit --omit=dev`
  reports no advisories. This advisory is **not** one of the eight Next.js
  advisories fixed by the December 2026 upgrade described above, and the upgrade
  did not change it.
- Free Supabase projects can pause after a period of inactivity (see section 10).
- The gaps listed under section 3: no automated test for the fixed 10-question
  count, no automated route test for the private-window share card, no automated
  test for signed-out start and submit, and no demo video yet. The Production address
  is https://exam-arena-lime.vercel.app; the local P1 changes are not deployed.

## Design tokens

`src/app/globals.css` ports the colours, typography, radii and spacing from
`design/DESIGN.md`, so mockup class names such as `bg-primary-container`,
`text-on-surface`, `font-label-md`, `gap-gutter` and `p-space-xl` work as written.
Extra tokens from `SPEC.md` section 8: `navy`, `deep-navy`, `info`, `warning`,
`success`, `danger`, `slate`, `charcoal`.

## Shared components (`src/components`)

- `Logo`: shield in `#6258E8` plus the "Exam Arena" wordmark on one line
- `Header`: full navigation with the active link from the current route
- `MinimalHeader`: logo only
- `Footer`
- `Button` / `ButtonLink`: primary and secondary
- `Badge`: Available, Completed, Closed, In progress, Time expired
- `icons.tsx`: inline Lucide-style line icons

## Project documents

- `PROJECT_BRIEF.md`: requirements and the core journey
- `SPEC.md`: technical decisions and the page map
- `design/`: mockups and the design system

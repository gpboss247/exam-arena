# Exam Arena: Build Spec

This file adds decisions on top of `PROJECT_BRIEF.md`. The requirements R1 to R6 in the brief always win. If anything here conflicts with the brief or the design, stop and ask.

## 1. Stack (fixed)

- Next.js (App Router) + TypeScript
- Tailwind CSS (port the design tokens, see section 8)
- PostgreSQL with Prisma
- Vitest for tests
- Deploy to Vercel, with a hosted Postgres database

**Approved dependencies only:** next, react, react-dom, tailwindcss, prisma, @prisma/client, bcryptjs, zod, vitest, tsx. Ask before adding anything else.

`@types/node` must be `^24` so that Vitest 5.1.2's `peerOptional @types/node@">=24.0.0"` range is satisfied.

| Package | Version | Purpose |
|---------|---------|---------|
| `next` | `16.5.3` | Framework |
| `react` | `19.3.0` | UI runtime |
| `react-dom` | `19.3.0` | UI runtime |
| `tailwindcss` | `4.3.3` | Styling |
| `prisma` | `7.10.1` (exact) | Prisma CLI (a regular dependency so Vercel `postinstall` can generate the client) |
| `@prisma/client` | `7.10.1` (exact) | Prisma Client |
| `@prisma/adapter-pg` | `7.10.1` (exact) | Prisma driver adapter for PostgreSQL |
| `pg` | `^8.23.1` | PostgreSQL driver used by the adapter |
| `dotenv` | `^18.0.10` | Loads `.env` for Prisma config files and scripts |
| `bcryptjs` | `^3.0.3` | Password hashing (ships its own types) |
| `zod` | `^4.6.7` | Schema validation for auth actions |
| `vitest` | `5.1.2` (exact) | Tests |
| `tsx` | `^4.23.15` (dev) | Runs TypeScript scripts (seed, db check) |
| `@types/pg` | `^8.15.6` (dev) | Types for `pg` |
| `@types/node` | `^24` (dev) | Types for the Node 24 runtime; required by Vitest 5.1.2's `peerOptional` range |
| `server-only` | `0.0.1` | Marks modules that must never be bundled for the browser |

Do not install Prisma 8 release candidates or any other Prisma major version. Never install `@types/bcryptjs` (v3 bundles its own types). Use exact pins for all three Prisma 7.10.1 packages.

## 2. Decisions

| # | Decision |
|---|----------|
| D1 | Each quiz has exactly 15 single-answer multiple-choice questions. Each question has 4 options, exactly one correct. The approved initial catalogue is 6 quizzes: 90 questions, 360 answer options (section 10). |
| D2 | Time limits are stored per quiz as `timeLimitSeconds`. Implemented: Web Development Fundamentals = 15 minutes (900 s), General Knowledge Challenge = 12 minutes (720 s). Proposed for the six-quiz catalogue (pending approval, section 11): 12 minutes for General Knowledge Challenge and Mathematics and Logical Reasoning; 15 minutes for the four technical quizzes. |
| D3 | Scoring: 1 point per correct answer, 0 for unanswered or wrong. Score is an integer out of the quiz's question count (15 for the initial catalogue), calculated only on the server. |
| D4 | **Starting a quiz creates the attempt.** Creation runs in one interactive transaction, in this order: (1) `SELECT … FOR SHARE` on the relevant `Quiz` row, by slug or id — the lock query carries **no** closure predicate; (2) an early closure check after the lock using `clock_timestamp()`, so a lock wait can never let a closed quiz accept a late start; (3) the question count and pass mark are read while the lock is held; (4) the attempt is inserted with both snapshots in the same atomic `INSERT`. `startedAt` and `deadlineAt` both derive from one `statement_timestamp()` in that `INSERT`, so the timer begins **after lock acquisition**, not at transaction start (`now()` is frozen at transaction start and must not be used here). The `INSERT` also enforces `clock_timestamp() < closesAt` on the locked row as a final authoritative closure gate, because row locking prevents concurrent changes to `closesAt` but cannot stop time advancing. There is a database UNIQUE constraint on (userId, quizId). Starting again while the attempt is still in progress returns the same attempt (resume); an existing attempt is always resolved before a closure refusal, so a closed quiz refuses only new attempts. If the insert hits the unique constraint, load the existing attempt and treat it as a resume. |
| D5 | **Second attempt:** if the attempt is already submitted, starting is refused (screen 07). If the attempt has passed its deadline without being submitted, starting is refused with the Time Expired screen (08). |
| D6 | **Submit** is one atomic step, inside a transaction. Accept only if `submittedAt IS NULL` and the database clock is at or before `deadlineAt`. Inside a transaction use `clock_timestamp()`, not `now()`, because `now()` is frozen at the start of the transaction. No grace period. A late submit is refused, stores no score, and still counts as the user's one attempt. Submitting an already-submitted attempt changes nothing and returns the existing result. |
| D7 | The browser timer is cosmetic. The server sends `secondsRemaining` when the page loads. The client anchors a deadline as `Date.now() + secondsRemaining * 1000` and recomputes the remaining time from the wall clock on every tick and when the tab becomes visible again (`performance.now()` is not used because it can pause while a device sleeps). Changing the device clock can only change the displayed time, never the server's decision. Because a request needs time to reach the server, the client submits automatically when the displayed time reaches `AUTO_SUBMIT_LEAD_SECONDS` (8 seconds) and locks the answers from that moment. The server never adds a grace period and alone decides whether a submission is accepted. A manual submit is not affected. |
| D8 | A quiz is **closed** when database `now() >= closesAt`. Correct answers and the review screen exist only for closed quizzes. New attempts on a closed quiz are refused ("This quiz has closed and is no longer accepting attempts."). For a read-only check, `now()` is enough. Attempt creation is different: after taking the `Quiz` row lock it re-checks closure with `clock_timestamp()`, and the `INSERT` itself repeats that predicate, so a quiz that closes during a lock wait or while the insert is blocked still refuses the start. |
| D9 | Auth: email + password (bcryptjs). Sessions are stored in the database; the cookie holds a random token (store only its SHA-256 hash), httpOnly, sameSite=lax, secure in production. Sign-up asks for full name, email, password. Display name = first name + last initial ("Onaimor G."). |
| D10 | Share: every submitted attempt gets a random unguessable `shareToken` (at least 16 random bytes, base64url). Public page `/r/[token]` needs no sign-in and shows only five fields: display name, quiz title, score, total question count and completion date. The question count comes from the attempt's stored snapshot; it is `NULL` for a legacy attempt whose original denominator was never recorded, and must then be rendered truthfully without a fabricated denominator. Pass/fail is never exposed here. Unknown token gives a friendly not-found page. Add `noindex`. |
| D11 | Seed data (script, safe to re-run): 15 invented users (shared demo password documented in README), 6 quizzes x 15 questions (90 questions, 360 options), no attempts. Question content must be accurate and unambiguous. The owner will review it. The development seed must not modify the content of an existing quiz if **any** attempt exists for that quiz, whether in progress, submitted or expired (section 12). Production content is loaded by a separate, explicitly invoked command and never by this development seed (section 12). |
| D12 | Two small scripts: close a quiz now, and reopen a quiz (`closesAt` = 365 days ahead). They exist for the development and demo workflow and are **not** the production availability tool. |
| D13 | **Snapshots at attempt creation (P1; authored locally, database migration and runtime verification pending).** `Attempt.totalQuestions` and `Attempt.passPercentage` are written when the attempt row is created, in the same atomic `INSERT` under the `FOR SHARE` lock on the `Quiz` row (D4), so a student is assessed against the question count and pass requirements in effect when they begin. Legacy attempts that have no stored denominator stay identifiable as historical results with an unrecorded total; no historical value is ever fabricated. |
| D14 | **Email verification (planned, P2).** A verification token is generated from at least 32 random bytes and only its hash is stored. The emailed link carries the token in a URL fragment, so the token never reaches the server on the initial HTTP GET. Consumption is an explicit POST Server Action that marks the token used in one atomic conditional `UPDATE`; GET must never consume a token. Verification must not become mandatory in production until the provider, sending domain and the real end-to-end flow have been tested (section 12). |
| D15 | **Migrations are forward-only.** An applied migration must never be edited. Recovery from a bad or partial migration is always a new forward migration; an applied migration is immutable in every database it has reached. |

## 3. Data model

- **User**: id, email (unique), passwordHash, fullName, displayName, createdAt
- **Session**: id, userId, tokenHash (unique), expiresAt
- **Quiz**: id, slug (unique), title, description, category, timeLimitSeconds, closesAt
- **Question**: id, quizId, position, text
- **Option**: id, questionId, position, text, isCorrect
- **Attempt**: id, userId, quizId, startedAt, deadlineAt, submittedAt (null until accepted), score (null until accepted), shareToken (unique, set on acceptance). **UNIQUE (userId, quizId).**
- **AttemptAnswer**: attemptId, questionId, optionId. UNIQUE (attemptId, questionId).

"Expired" is derived (not submitted and deadline passed). Do not store it.

### Additive fields (P1; authored locally, database migration and runtime verification pending)

These four fields are defined by migration `20261221090000_p1_pass_marks_snapshots_explanations`, which is authored locally but has **not** been applied to any database; the migration and its runtime verification are still pending. All four fields are nullable so existing rows stay valid:

| Field | Nullable | Meaning |
|-------|----------|---------|
| `Quiz.passPercentage` | yes | Configured pass mark for the quiz, 1 to 100. `NULL` means no pass mark is configured. A database CHECK constraint allows `NULL` or an integer between 1 and 100. |
| `Attempt.passPercentage` | yes | Snapshot of the quiz's pass mark, written when the attempt is created. `NULL` means no pass mark was recorded for that attempt. A database CHECK constraint allows `NULL` or an integer between 1 and 100. |
| `Attempt.totalQuestions` | yes | Snapshot of the quiz's question count, written when the attempt is created. `NULL` means the attempt predates snapshots and its historical denominator is unknown. A database CHECK constraint allows `NULL` or a non-negative integer. |
| `Question.explanation` | yes | Short explanation shown only in the authorized answer review (section 4). |

**Approved pass mark (PD1, approved):** **60% for all six initial quizzes**, configurable separately per quiz. For 15 questions, 9 correct answers pass and 8 fail. The migration sets `Quiz.passPercentage = 60` for the two existing initial quizzes (`general-knowledge-challenge`, `web-development-fundamentals`) only where the value is still `NULL`; this is a configuration update, **not** a historical `Attempt` backfill, and existing `Attempt.passPercentage` and `Attempt.totalQuestions` remain `NULL`.

Snapshot rules:

- The question count and the pass percentage are captured when the attempt is **created**, not when it is submitted (D13). A student is therefore assessed against the question count and pass requirements in effect when they began.
- Legacy attempts with no stored denominator must never be given a fabricated total or pass/fail outcome.
- The public share card's `total` may be `NULL` for such attempts (D10) and must be rendered truthfully.
- Pass/fail is derived on the server from stored integers, never from a client value, and is never exposed on the public share card.
- Percentage and pass/fail are derived by one pure helper from the stored integers. The pass comparison is exact integer arithmetic (`score * 100` against `passPercentage * totalQuestions`), never a rounded display value. The displayed percentage is floored, so with integer pass marks a failed attempt never displays at or above the pass mark. The incorrect count is derived only by that helper and is not added to the generic result object.

### Pass/fail eligibility

Pass/fail can be calculated **only** when both `Attempt.passPercentage` and `Attempt.totalQuestions` are recorded **and** `Attempt.totalQuestions > 0`. These five states are distinct and must not be collapsed into one another:

| State | Condition | Meaning |
|-------|-----------|---------|
| `not_recorded` | `Attempt.totalQuestions IS NULL` | The historical question-count denominator is unknown. No percentage, no unanswered count and no pass/fail can be produced. |
| `not_set` | `totalQuestions` is recorded and greater than 0, but `Attempt.passPercentage IS NULL` | The denominator is known, but no pass mark was configured for this attempt. Score and percentage are shown; pass/fail is not. |
| `not_applicable` | `Attempt.totalQuestions = 0` | A zero-question attempt. No percentage and no pass/fail are produced; the recorded score is displayed as recorded. |
| `passed` | Both snapshots are recorded and `totalQuestions > 0`, and the score meets or exceeds the recorded pass mark | The student passed under the requirements recorded for the attempt. |
| `failed` | Both snapshots are recorded and `totalQuestions > 0`, and the score is below the recorded pass mark | The student did not pass under the requirements recorded for the attempt. |

For a zero-question attempt (`Attempt.totalQuestions = 0`) the denominator is not positive, so **no percentage and no pass/fail** are calculated. The score is shown as it was recorded.

## 4. Pages and design files

| Route | Design file | Notes |
|-------|-------------|-------|
| `/` | 01-quiz-lobby | Real quizzes from the database. Card states: Available, Completed (Mint badge, "View Result" button), In progress ("Resume Quiz"), Closed (grey badge). "Explore Quizzes" links to the quiz list on this page (`/#quizzes`). |
| `/quizzes/[slug]` | 02-quiz-overview | Rules, time limit, "Start Quiz". |
| `/quizzes/[slug]/attempt` | 03-active-quiz, 04-submit-confirmation | Timer, progress, answers, confirm dialog. Keep answers in client state and mirror them to localStorage so a refresh does not lose them. |
| `/quizzes/[slug]/result` | 05-results | Own result only. Shows "Review answers" only when the quiz is closed. P1 (authored locally; database migration and runtime verification pending): score, recorded total, percentage, correct, incorrect and unanswered counts, the recorded pass mark, completion date, time taken, and pass/fail where both snapshots are recorded. See the historical result rendering rules below. |
| `/quizzes/[slug]/review` | 09-answer-review | Only after close, only for users who submitted. Shows each question, the submitted answer, the correct answer, correct/incorrect/unanswered status, and the explanation where one exists (P1; authored locally, database migration and runtime verification pending). Unanswered questions state that no answer was submitted. |
| `/r/[token]` | 06-public-share-card | Public. Exactly the five fields in D10. |
| refusal states | 07-second-attempt-blocked, 08-time-expired | Shown when the server refuses. |
| protected pages when signed out | 10-sign-in-required | |
| `/sign-in`, `/sign-up` | no design file | Reuse the card style from screen 10. |
| `/results` | no design file | "My Results": simple list of own submitted attempts (quiz, score, date, link). Reuse the quiz card style. |
| `/verify-email` (planned, P2) | no design file | Reads the token from the URL fragment and consumes it only on an explicit POST confirmation. Never consumed by the GET. |
| `/challenges` (planned, P8) | no design file | Weekly challenge page. The leaderboard is shown only after the challenge has closed. |

Mobile mockups are in `design/mobile/`.

### Historical result rendering rules (P1; authored locally, database migration and runtime verification pending)

Percentage and the unanswered count both require a recorded question-count denominator. When an attempt has no recorded denominator (`Attempt.totalQuestions IS NULL`, state `not_recorded`), the result page must:

- **Not** display a fabricated score denominator. Show the score alone, never as `score/guess`.
- **Not** display a percentage.
- **Not** calculate or display an unanswered count.
- **Not** show pass/fail.
- Display a clear indication that the historical total was not recorded.

The fields that can still be calculated reliably are shown: the stored score, the number of questions answered, the incorrect count derived from the score and the answered count, the completion date and the time taken. Nothing missing from history is invented to fill a gap.

The same rule applies wherever a result is rendered, including the public share card (D10), where `total` is `NULL` for such an attempt.

### Answer review rules

- The review exists only for the signed-in student's own submitted attempt on a closed quiz. Ownership, submitted-attempt and quiz-closing checks are enforced in the database query, not in the page.
- Correct answers and explanations must never reach a student who is taking an active quiz, has not submitted, or is viewing a quiz that has not yet closed.
- The review must show, for each question: the question text, the student's submitted answer, the correct answer, whether the answer was correct, incorrect or unanswered, and the explanation where one exists.
- For an unanswered question the review states clearly that no answer was submitted.

## 5. Server behaviour

- Put the logic in `src/server/` functions and keep route handlers thin, so tests can call the functions directly.
- Use database time for every deadline and close check. Never the app server clock. Three database functions are used, and the distinction matters:
  - `now()` for single-statement reads and read-only closure flags (`now() >= closesAt`, D8), and for any other check that reads the clock once for the whole statement. It is frozen at the start of a transaction, so it is **never** used inside the attempt-creation transaction.
  - `statement_timestamp()` for `startedAt` and `deadlineAt` inside the attempt-creation `INSERT` (D4), so both values share one instant and the timer starts after the `Quiz` row lock is acquired, not at transaction start.
  - `clock_timestamp()` for the post-lock closure check and the closure predicate inside the attempt `INSERT` (D4, D8), and for the authoritative submission deadline predicate inside a transaction (D6). `now()` is frozen at the start of a transaction, so it cannot detect a deadline that passes mid-transaction; the gating `UPDATE` therefore compares `clock_timestamp() <= deadlineAt`.
- Quiz data sent to the browser must never include `isCorrect`, correct option ids or `explanation` before the quiz closes. Select only the fields needed.
- On submit, accept only option ids that belong to the quiz's own questions. Ignore any score sent by the client.
- Scores and pass/fail are decided on the server from stored integers. No client value is trusted.
- Attempt snapshots (D13) are written when the attempt is created, inside the same atomic `INSERT` that creates it, under the `FOR SHARE` lock on the `Quiz` row (D4).
- Attempt creation's `INSERT` carries the final closure predicate `clock_timestamp() < closesAt` on the locked `Quiz` row. The post-lock `clock_timestamp()` check is an early refusal; the `INSERT` predicate is the authoritative safeguard, because row locking cannot stop time advancing.
- Authentication and session security must not be weakened. Existing protections stay in force: hashed session tokens, httpOnly/sameSite/secure cookie flags, database-clock expiry, and the one-attempt rule.
- New verification tokens are stored as hashes. The raw token is never stored, logged or returned.
- Verification-link consumption is an explicit POST Server Action; a GET must never consume a token (D14).
- Authentication rate limiting is planned for sign-in, sign-up and verification resends (section 11). Its admission rules, concurrency behaviour, privacy handling and trusted-IP handling must be designed during P2. The currently documented hosting-level WAF rule is **not** active and must not be assumed to exist.
- Migrations are forward-only (D15).
- Errors return `{ error: { code, message } }`:

| Code | Status | Message |
|------|--------|---------|
| UNAUTHENTICATED | 401 | Sign in to start your challenge. |
| ATTEMPT_ALREADY_USED | 409 | You've already completed this quiz. Each student is allowed one attempt per quiz. Your previous attempt has already been recorded. |
| DEADLINE_PASSED | 403 | Your submission was not accepted because the quiz deadline has passed. |
| QUIZ_CLOSED | 403 | This quiz has closed and is no longer accepting attempts. |
| REVIEW_NOT_AVAILABLE | 403 | Answer review will become available when this quiz officially closes. |

## 6. Required tests (Vitest, against the test database only)

The test setup must refuse to run if `DATABASE_URL_TEST` is missing or equal to `DATABASE_URL`. To simulate a late submit, set the attempt's `deadlineAt` to the past directly in the test database.

1. A second start after a submitted attempt is refused, and only one attempt row exists.
2. Two simultaneous starts for the same user and quiz create exactly one attempt.
3. A late submit is refused with the DEADLINE_PASSED message, and no score is stored.
4. Two simultaneous submits: exactly one is accepted, and the score is stored once.
5. Score is calculated on the server: a client-sent score is ignored.
6. Quiz data returned before close contains no correctness information.
7. Review is refused before close and allowed after.
8. The share page works without a session, exposes no email, user id or answers, and an unknown token gives not-found.
9. Starting or submitting while signed out is refused.
10. Submitting an option that belongs to another question or quiz is rejected.
11. The quiz list for a signed-out visitor returns each quiz exactly once with attemptState none, even when attempts exist.
12. getQuizActions keeps View Result and Resume Quiz for a closed quiz when the user has a submitted or in-progress attempt.
13. A closed quiz refuses a new start but still lets a student with an in-progress attempt resume it.

### Required tests for the planned work (P1 to P3, not yet written)

These are required once the corresponding phase is implemented. They are listed here so the specification and the tests agree.

**Results, snapshots and pass/fail (P1)**

14. A 15-question quiz whose fixture sets a 60% pass mark: 9 correct passes and 8 correct fails. The 60% is the approved product pass mark (PD1, section 11) and is configurable per quiz.
15. `Attempt.totalQuestions` and `Attempt.passPercentage` are written when the attempt is created, and a later change to the quiz does not alter a stored attempt.
16. `not_set`: an attempt whose `Attempt.totalQuestions` is a recorded positive integer and whose `Attempt.passPercentage` is `NULL` reports "no pass mark recorded", never passed or failed. Its score and percentage are shown; no pass/fail status is produced.
17. `not_recorded`: an attempt whose `Attempt.totalQuestions` is `NULL` reports an unrecorded total, with no percentage, no unanswered count and no pass/fail.
18. Unanswered questions are counted as unanswered, never as incorrect.
19. The public share card still exposes exactly five fields, and `total` may be `NULL` for a legacy attempt.
20. `explanation` is absent from every query a student can reach before the quiz closes.
20a. A zero-question attempt (`Attempt.totalQuestions = 0`): no percentage and no pass/fail are produced, and the recorded score remains available and is displayed as recorded.
20b. Attempt creation waits while a content transaction holds `FOR UPDATE` on the `Quiz` row; no attempt is inserted before the lock is released; the snapshots reflect the committed question count and pass mark; and the recorded `startedAt` is not earlier than the lock-release boundary (it comes from the `INSERT`'s `statement_timestamp()`, not the transaction-start `now()`).
20c. The `INSERT`'s own closure predicate refuses an attempt when the quiz closes while the insert is blocked, even though the post-lock early check had already passed.
20d. Simultaneous attempts by one user still produce exactly one row, and two different users starting the same quiz concurrently both succeed (`FOR SHARE` does not serialise starts).
20e. The database rejects `passPercentage` outside 1..100 and `totalQuestions` below 0; `NULL` stays allowed.

**Email verification (P2)**

21. Only the token hash is stored; the raw token never appears in the database.
22. An expired or already-used token is refused.
23. Two simultaneous consumptions of the same token succeed exactly once.
24. A GET on the verification route never consumes a token.
25. Concurrent resend requests beyond the limit admit exactly the allowed number.
26. When mandatory email-verification enforcement is enabled, a new registration creates no session until the account is verified. While enforcement is disabled (the initial deployment in the rollout, section 12), a new registration still creates its session, and the verification email is sent without gating sign-in.
27. An existing account and a new address produce the same sign-up response.

**Content catalogue (P3)**

28. The catalogue has 6 quizzes, 15 questions each, 90 questions, 360 options and 90 non-empty explanations.
29. Every question has exactly 4 options and exactly one correct option.
30. Each quiz has exactly 5 easy, 5 intermediate and 5 challenging questions.
31. No two questions have identical text, and no two options in a question have identical text.
32. The development seed refuses to modify a quiz that has **any** attempt, whether in progress, submitted or expired, and it stops without changing that quiz's content. A no-op repeat run makes no write and stays idempotent. A concurrent attempt-creation request and a content change are serialised by the same row lock on the relevant `Quiz` row, taken by both transactions before their respective check and write, so the content update cannot slip in between the attempt check and the write; the one-attempt rule and the atomicity of attempt creation are preserved.

## 7. Out of scope

**Out of scope for the core launch, and not planned:**

- Password reset.
- Payment functionality.
- Admin screens.
- Stretch item S1 (tab-switch logging). It stays out of scope unless separately approved. Stretch work starts only after the core journey works end to end, with tests, on the live address.

**Approved future work, not part of the core launch:**

These features were listed as out of scope when this specification was first written. They are now approved future work (section 13), but they are **not** part of the core launch and must not delay it:

- Email verification (P2).
- Beat My Score challenge links.
- Weekly challenges with a leaderboard that is shown only after the challenge closes.
- Branded social share-card link previews. Stretch item S2 (a score card image people can post) describes the same feature as this work and is part of it; it is not a separate out-of-scope item.

None of these is implemented. The core launch scope is unchanged: the six-quiz catalogue, the timed attempt, server-side scoring, results and answer review, and the public share card.

## 8. Design rules

- `design/DESIGN.md` and the `design/*.html` files are the source of truth for the look. The PNGs are visual references. If you cannot view images, use the HTML.
- Port the tokens (colors, fonts, radii, spacing, typography) from `design/DESIGN.md` and the Tailwind config inside the HTML into the project's Tailwind setup, keeping the same class names so the mockup classes work.
- Fonts: Sora (headings) and Inter (body) through `next/font`, with sans-serif fallbacks.
- Do not copy the Stitch CDN scripts or the temporary image links. Use one shield logo SVG everywhere (all breakpoints). The active nav link follows the current route, not the mockups.
- Timers and scores use tabular numerals. Amber is for time only, Mint for success only, Soft Red for rejections only.

### Approved brand identity

The Exam Arena identity is the **Scholar Shield**: an open book integrated into a simple shield silhouette, with a distinctive interlocking **EA** monogram, above the **EXAM ARENA** wordmark.

- Primary colour `#6258E8`.
- Typography: Sora for headings, Inter for body copy.
- Tone: premium, modern, minimalist educational technology.
- It is **not** a traditional school crest. Avoid laurel wreaths, graduation caps, ribbons, ornate seals, ornamental borders and unnecessary decoration.
- The identity must stay legible at small sizes and work on both light and dark backgrounds.
- Planned assets: a primary emblem with wordmark, a standalone emblem, a favicon, and share-card branding. Reuse one system rather than duplicating components.

## 9. Done when (from the brief)

- A test shows a second attempt and a late submit are both refused with a clear sentence.
- The share card opens in a private window.
- Live address works. README lists the demo accounts and how to run the tests.
- 3 to 4 minute demo video.

## 10. Approved initial quiz catalogue

The initial catalogue contains **six** quizzes. Each contains exactly **15** questions, with **5 easy**, **5 intermediate** and **5 challenging** questions.

| # | Quiz | Slug | Status |
|---|------|------|--------|
| 1 | General Knowledge Challenge | `general-knowledge-challenge` | Slug already in use; preserve it |
| 2 | Programming Fundamentals | `programming-fundamentals` | New |
| 3 | Web Development Fundamentals | `web-development-fundamentals` | Slug already in use; preserve it |
| 4 | Database Management Essentials | `database-management-essentials` | New |
| 5 | Computer Science Fundamentals | `computer-science-fundamentals` | New |
| 6 | Mathematics and Logical Reasoning | `mathematics-and-logical-reasoning` | New |

Totals for the initial catalogue:

| Item | Total |
|------|------:|
| Quizzes | 6 |
| Questions per quiz | 15 |
| Questions overall | 90 |
| Easy questions | 30 |
| Intermediate questions | 30 |
| Challenging questions | 30 |
| Options per question | 4 |
| Answer options overall | 360 |
| Explanations | 90 |

Content rules:

- Every question has exactly one correct answer and three plausible incorrect options.
- Every question has a short, accurate and useful explanation.
- Questions must be factually accurate, unambiguous, clearly worded and free of date-sensitive claims.
- No duplicated or reworded questions.
- Difficulty labels must match the intended level.

### Difficulty storage (proposed)

Difficulty is proposed to be stored as **authoring metadata in the content definition**, not as a database column, because the application does not display or filter by difficulty. This is pending approval (section 11).

### Category browsing (proposed)

Category filter chips on the Explore Quizzes page are the proposed browsing experience. No separate category routes are planned. This is pending approval (section 11).

## 11. Pending decisions (awaiting owner approval)

These are **recommendations, not approved requirements**. None of them may be treated as final until the owner approves it.

| # | Decision | Status |
|---|----------|--------|
| PD1 | Pass mark: 60% for all six initial quizzes, configurable per quiz | **Approved** |
| PD2 | Time limits: 12 minutes for General Knowledge Challenge and Mathematics and Logical Reasoning; 15 minutes for the four technical quizzes | Proposed |
| PD3 | Open-ended availability for the six core quizzes using the `2099-12-31T23:59:59.000Z` sentinel | Proposed |
| PD4 | Email verification policy: block sign-in until verified, 24-hour token expiry, three resends per account per hour | Proposed |
| PD5 | Email provider selection. Resend is only a candidate; no provider is chosen | Proposed |
| PD6 | Category filter chips on the Explore Quizzes page | Proposed |
| PD7 | Question difficulty stored as authoring metadata rather than a database column | Proposed |
| PD8 | One attempt per student per weekly challenge | Proposed |
| PD9 | Public leaderboard display: rank, display name, score and completion duration only | Proposed |
| PD10 | Weekly challenge scheduling and ranking policy | Proposed |
| PD11 | Dedicated production content-seeding database role | Proposed |
| PD12 | Manual content-quality sign-off before any production seeding | Proposed |
| PD13 | Historical attempt corrections only where the original denominator can be independently established | Proposed |

Also pending: the authentication rate-limiting limits and their delivery phase.

The five-field public share contract is approved (D10), and the truthful rendering of a `NULL` public `total` is specified in section 4. Neither is pending.

## 12. Implementation safeguards

These are architectural rules for the planned work. Where they describe future behaviour, they are **not yet implemented**.

**Authentication and sessions**

- Existing session and authentication security must not be weakened.
- New verification tokens are stored as hashes; the raw token is never stored.
- Verification-link consumption is an explicit POST operation. GET must never consume a token.
- The verification link carries the token in a URL fragment so the raw token is not sent in the initial HTTP request.
- Email verification must not become mandatory in production until the email provider, the sending domain and the actual end-to-end verification flow have been tested.

**Verification rollout**

Mandatory email verification is activated only through this sequence, in order:

1. Select the email provider, authenticate the sending domain, and perform a basic delivery test. This test does not use a product verification link, because the product flow does not exist yet.
2. Apply migration M2, including the correct existing-account backfill and the temporary database default.
3. Deploy the new application with verification enforcement **disabled**.
4. Test a real production registration, email delivery, fragment-link confirmation and resend behaviour.
5. Confirm the new deployment is the only application version serving traffic.
6. Apply M2b to remove the temporary database default.
7. Activate mandatory verification, and only after the preceding checks pass.

Enforcement must not be switched on before step 7. A production verification link must not be described as tested before the application flow that consumes it exists.

**Rate limiting**

Authentication rate limiting is planned for sign-in, sign-up and verification resends. Its admission rules, concurrency behaviour, privacy handling and trusted-IP handling must be designed during P2. The currently documented hosting-level WAF rule is not active.

**Migrations**

- Migrations are forward-only. An applied migration must never be edited.
- Recovery uses a new forward migration.
- The P1 migration `20261221090000_p1_pass_marks_snapshots_explanations` is authored locally; it has **not** been applied to any database, and database-backed and runtime verification are still pending. It is additive, atomic (`BEGIN; … COMMIT;`) and forward-only. It adds four nullable columns, three CHECK constraints and one narrowly scoped configuration `UPDATE` (60% for the two existing initial quiz slugs, only where `NULL`). It performs no historical `Attempt` backfill. PostgreSQL validates existing rows when a CHECK constraint is added, so the migration is run outside a busy window. Later migrations (P2, P3) are still proposed.

**Attempt snapshots**

- Snapshots are captured when the attempt is created (D13).
- The development seed must not modify the content of an existing quiz if **any** attempt exists for that quiz, whether in progress, submitted or expired.
- A repeat run that changes nothing must stay idempotent: it makes no write and reports the quizzes as already complete.
- Any operation that changes quiz content must be synchronized with attempt creation, so a race between the attempt check and the content update cannot leave a student assessed against a different question set. Both sides take the same row lock on the relevant `Quiz` row, as the first statement of their transaction:
  - The transaction that modifies quiz content acquires `SELECT … FOR UPDATE` on the relevant `Quiz` row **before** checking for attempts or changing questions and options.
  - The transaction that creates an attempt acquires `SELECT … FOR SHARE` on that `Quiz` row **before** the closure re-check, the snapshot reads and the attempt `INSERT`.
  - Both operations use the same row lock on the same row, so either the content change completes before an attempt is created, or the attempt is created first and prevents the content change. Two concurrent attempt creations do not block each other.
  - The attempt-creation `INSERT` also enforces `clock_timestamp() < closesAt`, because locking prevents concurrent changes to `closesAt` but cannot stop time advancing.
  - This preserves the existing one-attempt rule and the atomicity of attempt creation. Question versioning and new schema fields are out of scope for this safeguard.

**Production content seeding**

- Production content seeding is a separate, explicitly invoked command.
- It is restricted to creating Quiz, Question and Option records.
- It must never create demo users, sessions or attempts.
- Production migrations, seeding and deployment always require explicit owner approval.
- The production seeder must be idempotent by quiz slug and must not reopen or modify an existing quiz.

## 13. Future roadmap (approved direction, not yet implemented)

These three features are approved for the roadmap. They must not delay the core launch.

1. **Real social share-card link previews.** A branded preview image for public result links, using only the existing five public fields and never exposing private information. This is the same feature as stretch item S2 (a score card image people can post).
2. **Beat My Score challenge links.** A student can share a challenge inviting someone else to take the same quiz and beat their score, without exposing private account details or internal identifiers.
3. **Weekly challenges with a post-close leaderboard.** A recurring weekly challenge where the leaderboard becomes visible only after the challenge has closed.

All three are planned only. None is implemented.

## 14. Known conflict with the brief (resolved)

`PROJECT_BRIEF.md` states "Seed with 2 invented quizzes of 10 questions". That line predates the approved six-quiz, fifteen-question catalogue and has not been edited, because the brief must not be modified.

**The owner has confirmed the resolution:** that old two-quiz, ten-question seed-count instruction is superseded by the approved six-quiz, fifteen-question catalogue in section 10 of this specification. The 15 demo users remain part of the development seed.

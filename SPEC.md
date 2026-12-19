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
| D1 | Each quiz has exactly 10 single-answer multiple-choice questions. Each question has 4 options, exactly one correct. |
| D2 | Time limits: Web Development Fundamentals = 15 minutes, General Knowledge Challenge = 12 minutes. Stored per quiz as `timeLimitSeconds`. |
| D3 | Scoring: 1 point per correct answer, 0 for unanswered or wrong. Score is an integer out of 10, calculated only on the server. |
| D4 | **Starting a quiz creates the attempt.** `startedAt` is the database time (SQL `now()`), `deadlineAt = startedAt + timeLimitSeconds`. There is a database UNIQUE constraint on (userId, quizId). Starting again while the attempt is still in progress returns the same attempt (resume). If the insert hits the unique constraint, load the existing attempt and treat it as a resume. |
| D5 | **Second attempt:** if the attempt is already submitted, starting is refused (screen 07). If the attempt has passed its deadline without being submitted, starting is refused with the Time Expired screen (08). |
| D6 | **Submit** is one atomic step, inside a transaction. Accept only if `submittedAt IS NULL` and the database clock is at or before `deadlineAt`. Inside a transaction use `clock_timestamp()`, not `now()`, because `now()` is frozen at the start of the transaction. No grace period. A late submit is refused, stores no score, and still counts as the user's one attempt. Submitting an already-submitted attempt changes nothing and returns the existing result. |
| D7 | The browser timer is cosmetic. The server sends `secondsRemaining` when the page loads. The client anchors a deadline as `Date.now() + secondsRemaining * 1000` and recomputes the remaining time from the wall clock on every tick and when the tab becomes visible again (`performance.now()` is not used because it can pause while a device sleeps). Changing the device clock can only change the displayed time, never the server's decision. Because a request needs time to reach the server, the client submits automatically when the displayed time reaches `AUTO_SUBMIT_LEAD_SECONDS` (8 seconds) and locks the answers from that moment. The server never adds a grace period and alone decides whether a submission is accepted. A manual submit is not affected. |
| D8 | A quiz is **closed** when database `now() >= closesAt`. Correct answers and the review screen exist only for closed quizzes. New attempts on a closed quiz are refused ("This quiz has closed and is no longer accepting attempts."). |
| D9 | Auth: email + password (bcryptjs). Sessions are stored in the database; the cookie holds a random token (store only its SHA-256 hash), httpOnly, sameSite=lax, secure in production. Sign-up asks for full name, email, password. Display name = first name + last initial ("Onaimor G."). |
| D10 | Share: every submitted attempt gets a random unguessable `shareToken` (at least 16 random bytes, base64url). Public page `/r/[token]` needs no sign-in and shows only: display name, quiz title, score out of 10, completion date. Unknown token gives a friendly not-found page. Add `noindex`. |
| D11 | Seed data (script, safe to re-run): 15 invented users (shared demo password documented in README), 2 quizzes x 10 questions, no attempts. Question content must be accurate and unambiguous. The owner will review it. |
| D12 | Two small scripts: close a quiz now, and reopen a quiz (closesAt = 365 days ahead). They exist for the demo video. |

## 3. Data model

- **User**: id, email (unique), passwordHash, fullName, displayName, createdAt
- **Session**: id, userId, tokenHash (unique), expiresAt
- **Quiz**: id, slug (unique), title, description, category, timeLimitSeconds, closesAt
- **Question**: id, quizId, position, text
- **Option**: id, questionId, position, text, isCorrect
- **Attempt**: id, userId, quizId, startedAt, deadlineAt, submittedAt (null until accepted), score (null until accepted), shareToken (unique, set on acceptance). **UNIQUE (userId, quizId).**
- **AttemptAnswer**: attemptId, questionId, optionId. UNIQUE (attemptId, questionId).

"Expired" is derived (not submitted and deadline passed). Do not store it.

## 4. Pages and design files

| Route | Design file | Notes |
|-------|-------------|-------|
| `/` | 01-quiz-lobby | Real quizzes from the database. Card states: Available, Completed (Mint badge, "View Result" button), In progress ("Resume Quiz"), Closed (grey badge). "Explore Quizzes" links to the quiz list on this page (`/#quizzes`). |
| `/quizzes/[slug]` | 02-quiz-overview | Rules, time limit, "Start Quiz". |
| `/quizzes/[slug]/attempt` | 03-active-quiz, 04-submit-confirmation | Timer, progress, answers, confirm dialog. Keep answers in client state and mirror them to localStorage so a refresh does not lose them. |
| `/quizzes/[slug]/result` | 05-results | Own result only. Shows "Review answers" only when the quiz is closed. |
| `/quizzes/[slug]/review` | 09-answer-review | Only after close, only for users who submitted. |
| `/r/[token]` | 06-public-share-card | Public. |
| refusal states | 07-second-attempt-blocked, 08-time-expired | Shown when the server refuses. |
| protected pages when signed out | 10-sign-in-required | |
| `/sign-in`, `/sign-up` | no design file | Reuse the card style from screen 10. |
| `/results` | no design file | "My Results": simple list of own submitted attempts (quiz, score, date, link). Reuse the quiz card style. |

Mobile mockups are in `design/mobile/`.

## 5. Server behaviour

- Put the logic in `src/server/` functions and keep route handlers thin, so tests can call the functions directly.
- Use database time (`now()`) for every deadline and close check. Never the app server clock.
- Quiz data sent to the browser must never include `isCorrect` or correct option ids before the quiz closes. Select only the fields needed.
- On submit, accept only option ids that belong to the quiz's own questions. Ignore any score sent by the client.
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

## 7. Out of scope

Leaderboards, admin screens, payments, email, password reset, and stretch items S1 (tab-switch logging) and S2 (score card image). Stretch work starts only after the core journey works end to end, with tests, on the live address.

## 8. Design rules

- `design/DESIGN.md` and the `design/*.html` files are the source of truth for the look. The PNGs are visual references. If you cannot view images, use the HTML.
- Port the tokens (colors, fonts, radii, spacing, typography) from `design/DESIGN.md` and the Tailwind config inside the HTML into the project's Tailwind setup, keeping the same class names so the mockup classes work.
- Fonts: Sora (headings) and Inter (body) through `next/font`, with sans-serif fallbacks.
- Do not copy the Stitch CDN scripts or the temporary image links. Use one shield logo SVG everywhere (all breakpoints). The active nav link follows the current route, not the mockups.
- Timers and scores use tabular numerals. Amber is for time only, Mint for success only, Soft Red for rejections only.

## 9. Done when (from the brief)

- A test shows a second attempt and a late submit are both refused with a clear sentence.
- The share card opens in a private window.
- Live address works. README lists the demo accounts and how to run the tests.
- 3 to 4 minute demo video.

# Exam Arena

A timed-quiz practice platform. Students open a quiz, answer 10 questions against
a visible timer, submit once, and share their score through a public link.

This repository currently covers the project scaffold, the design foundation, the
static Quiz Lobby, and the database layer (Prisma schema, migrations, seed data).
Authentication and quiz logic come in later phases.

## Database architecture

Two separate Supabase-hosted PostgreSQL projects are used:

- **Development database** (`exam-arena`): migrated and seeded; used by the app
  during development.
- **Test database** (`exam-arena-test`): migrated but **not seeded**, so the test
  suite starts from empty application tables.

Prisma manages the `public` schema only. PostgreSQL `timestamptz(3)` is used for
every timestamp so all deadline and quiz-closing decisions use the database clock.

### Environment variables

| Variable | Purpose |
|----------|---------|
| `DATABASE_URL` | Development database (Session Pooler) |
| `DATABASE_URL_TEST` | Test database (Session Pooler), must differ from `DATABASE_URL` |

Copy `.env.example` to `.env` and fill in both values. Never commit `.env`.

## Stack

- Next.js (App Router, TypeScript, `src/` directory)
- Tailwind CSS v4 (design tokens live in `src/app/globals.css`)
- Sora (headings) and Inter (body) loaded with `next/font`
- Prisma ORM 7.10.1 with the `@prisma/adapter-pg` driver adapter
- Supabase PostgreSQL (development and test projects)

### TLS

`src/server/pg-options.ts` embeds Supabase's public root CA and verifies the
pooler certificate and hostname (`rejectUnauthorized: true`). If Supabase rotates
its certificate, replace the embedded constant with the CA downloaded from the
Supabase dashboard (Database settings → SSL configuration).

## Getting started

```powershell
npm.cmd install
Copy-Item .env.example .env   # fill in DATABASE_URL and DATABASE_URL_TEST
npm.cmd run db:migrate        # first time only: applies migrations
npm.cmd run db:seed           # first time only: loads demo data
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

Prisma Client is generated automatically by the `postinstall` script. Every Prisma
command needs `--config prisma7.config.ts` (or `prisma7.test.config.ts` for the test
database); the npm scripts above already include it.

## Demo accounts

The seed creates 15 demo users. Sign in with any of these emails:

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

Shared demo password: `ArenaDemo2026!`

## Known limitations

- No rate limiting or lockout on sign-in or sign-up.
- No email verification.
- No password reset.

## Tests

Run the suite with:

```powershell
npm.cmd test
```

- Database tests use only `DATABASE_URL_TEST`. `tests/setup.ts` is the only
  module that selects the database: it validates the two URLs, then replaces
  `DATABASE_URL` with the test URL before any Prisma client is imported.
- The guard (`tests/env-guard.ts`) rejects a test URL that points at the same
  underlying database. That includes two Supabase connection URLs identifying
  the same project (even through different hosts, ports or pooler usernames),
  two ordinary PostgreSQL URLs with the same host and database name, and any
  Supabase endpoint whose project cannot be identified safely.
- Fixtures (`tests/helpers/fixtures.ts`) create their own rows with unique
  suffixes and are removed using registered IDs plus parent-scoped discovery,
  so a partially created fixture is still cleaned up.
- The TEST database must already have its migrations applied:

  ```powershell
  npm.cmd run db:migrate:test
  ```

- Tests do not run migrations and do not seed the database.
- Test files run one at a time (`fileParallelism: false`) and in isolation
  (`isolate: true`) because they share one test database.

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
- `Badge`: Available, Completed, Closed, In progress
- `icons.tsx`: inline Lucide-style line icons

## Project documents

- `PROJECT_BRIEF.md`: requirements and the core journey
- `SPEC.md`: technical decisions and the page map
- `design/`: mockups and the design system

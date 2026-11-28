# Exam Arena

A timed-quiz practice platform. Students open a quiz, answer 10 questions against
a visible timer, submit once, and share their score through a public link.

This is Phase 1: project scaffold, design foundation and the static Quiz Lobby.
Database, authentication and quiz logic come in later phases.

## Stack

- Next.js (App Router, TypeScript, `src/` directory)
- Tailwind CSS v4 (design tokens live in `src/app/globals.css`)
- Sora (headings) and Inter (body) loaded with `next/font`

## Getting started

```powershell
npm install
Copy-Item .env.example .env   # fill in DATABASE_URL and DATABASE_URL_TEST
npm run dev
```

Open http://localhost:3000.

| Command | What it does |
|---------|--------------|
| `npm run dev` | Start the dev server |
| `npm run build` | Production build (also type-checks) |
| `npm run lint` | ESLint |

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

Demo accounts and test instructions are added in the database and testing phases.

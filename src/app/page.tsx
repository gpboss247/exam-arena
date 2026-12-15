import Badge, { type BadgeStatus } from "@/components/Badge";
import { ButtonLink } from "@/components/Button";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import { getCurrentUser } from "@/server/auth/session-cookie";
import {
  formatTimeLimit,
  getQuizActions,
  listQuizzes,
  type QuizSummary,
} from "@/server/quizzes";
import {
  IconArrowRight,
  IconClock,
  IconHelp,
  IconOneAttempt,
  IconShare,
  IconShieldCheck,
} from "@/components/icons";

/** Badge for a quiz card, per section 2 of the Phase 4 rules. */
function badgeFor(quiz: QuizSummary): BadgeStatus {
  switch (quiz.attemptState) {
    case "submitted":
      return "completed";
    case "expired":
      return "expired";
    case "in_progress":
      return "in-progress";
    case "none":
      return quiz.isClosed ? "closed" : "available";
  }
}


const guarantees = [
  {
    Icon: IconOneAttempt,
    title: "One Attempt Only",
    copy: "One attempt per person per quiz.",
  },
  {
    Icon: IconClock,
    title: "Defined Time Limit",
    copy: "Each quiz has a defined time limit.",
  },
  {
    Icon: IconShieldCheck,
    title: "Secure Scoring",
    copy: "Results are calculated securely.",
  },
  {
    Icon: IconShare,
    title: "Shareable Results",
    copy: "Scores can be shared through a public link.",
  },
];

// The header renders the signed-in user, so this route must not be prerendered.
export const instant = false;

export default async function Home() {
  const user = await getCurrentUser();
  const quizzes = await listQuizzes(user?.id ?? null);
  return (
    <>
      <Header user={user ? { displayName: user.displayName } : null} />
      <main id="main-content" tabIndex={-1} className="w-full bg-surface pt-16">
        <div className="mx-auto max-w-[1440px] px-space-md py-space-lg sm:px-margin">
          <div className="flex w-full flex-col">
            <QuizLobbyHero />
            <AvailableQuizzes quizzes={quizzes} />
            <Guarantees />
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}

function HexPattern() {
  return (
    <svg
      aria-hidden="true"
      className="absolute inset-0 h-full w-full text-primary-fixed/10 opacity-70"
      viewBox="0 0 500 400"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <pattern id="hex-grid" width="56" height="97" patternUnits="userSpaceOnUse">
          <path
            d="M28 0 L56 16.16 V48.5 L28 64.66 L0 48.5 V16.16 Z M0 48.5 L28 64.66 V97 L0 80.84 V48.5 Z M56 48.5 L28 64.66 V97 L56 80.84 V48.5 Z"
            stroke="currentColor"
            strokeWidth="1"
            fill="none"
          />
        </pattern>
        <linearGradient id="hex-glow" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#6258E8" stopOpacity="0.35" />
          <stop offset="50%" stopColor="#3D8BFF" stopOpacity="0.15" />
          <stop offset="100%" stopColor="#11182B" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#hex-grid)" />
      <circle cx="250" cy="200" r="160" fill="url(#hex-glow)" />
    </svg>
  );
}

function QuizLobbyHero() {
  return (
    <section className="relative overflow-hidden rounded-xl bg-on-secondary-fixed p-space-xl text-on-primary shadow-xl lg:p-14">
      <div aria-hidden="true" className="pointer-events-none absolute -top-24 -right-24 h-96 w-96 rounded-full bg-primary-container/25 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 right-1/4 h-80 w-80 rounded-full bg-tertiary-container/20 blur-3xl" />

      {/* From lg the hero is a two-column grid: copy left, preview panel right.
          Below lg the panel is no longer positioned over the copy. */}
      <div className="relative z-10 grid grid-cols-1 items-center gap-space-xl lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-space-xl">
        <div className="flex max-w-2xl flex-col items-start gap-space-md">
          <span className="inline-block whitespace-nowrap font-label-md text-label-md uppercase tracking-widest text-primary-fixed-dim sm:font-label-sm sm:text-label-sm">
            Assessment Platform
          </span>
          <h1 className="font-sora text-display-lg-mobile font-bold tracking-[-0.02em] text-on-primary sm:text-display-lg">
            Your next challenge starts here.
          </h1>
          <p className="max-w-xl font-body-lg text-body-lg text-secondary-fixed-dim">
            Sharpen your knowledge, practise under pressure and see what you can achieve.
          </p>
          <div className="pt-space-sm">
            <ButtonLink href="#quizzes">
              <span className="leading-none">Explore Quizzes</span>
              <IconArrowRight className="h-[18px] w-[18px] shrink-0" />
            </ButtonLink>
          </div>
        </div>

        {/* In-flow preview panel: hidden below sm, stacked under the copy from
            sm to lg, and beside the copy from lg up. Never overlays text. */}
        <div className="pointer-events-none relative hidden w-full items-center justify-center sm:flex lg:w-60">
          <HexPattern />
          <div className="relative z-10 hidden w-full max-w-xs flex-col gap-space-xs rounded-xl border border-primary-container/30 bg-on-secondary-fixed/80 p-space-md shadow-xl backdrop-blur-md md:w-60">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <IconClock className="h-[18px] w-[18px] shrink-0 text-warning" />
                <span className="whitespace-nowrap font-label-md text-label-md uppercase tracking-wider text-primary-fixed-dim sm:font-label-sm sm:text-label-sm">
                  Time Limit
                </span>
              </div>
              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-primary-container" />
            </div>
            <div className="my-1 font-sora text-headline-lg font-bold tracking-tight text-white tabular-nums">
              15:00
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-outline-variant/20 pt-1 whitespace-nowrap">
              <span className="whitespace-nowrap font-label-md text-label-md uppercase tracking-wider text-secondary-fixed-dim sm:font-label-sm sm:text-label-sm">
                Example Quiz
              </span>
              <span className="whitespace-nowrap font-label-md text-label-md uppercase tracking-wider text-secondary-fixed-dim sm:font-label-sm sm:text-label-sm">
                10 Questions
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function AvailableQuizzes({ quizzes }: { quizzes: QuizSummary[] }) {
  return (
    <section id="quizzes" className="mt-space-xl flex scroll-mt-24 flex-col gap-space-lg">
      <div className="flex flex-col gap-space-xs">
        <h2 className="font-sora text-headline-lg-mobile font-semibold tracking-[-0.015em] text-on-surface sm:text-headline-lg">
          Available Quizzes
        </h2>
        <p className="font-body-md text-body-md text-on-surface-variant">
          Select an assessment below to review the parameters and begin.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-gutter md:grid-cols-2">
        {quizzes.map((quiz, index) => {
          const actions = getQuizActions(quiz, "lobby");
          const primary = actions.primary;
          const indexLabel = `${String(index + 1).padStart(2, "0")} / ${quiz.category.toUpperCase()}`;

          return (
            <article
              key={quiz.id}
              className="flex flex-col justify-between gap-space-lg rounded-xl border border-navy/[0.08] bg-surface-container-lowest p-space-lg shadow-sm transition-all duration-300 hover:shadow-xl sm:p-space-xl"
            >
              <div className="flex flex-col gap-space-md">
                <div className="flex items-center justify-between gap-space-sm">
                  <Badge status={badgeFor(quiz)} />
                  <span className="min-w-0 truncate text-right whitespace-nowrap font-label-md text-label-md uppercase tracking-wider text-on-surface-variant sm:font-label-sm sm:text-label-sm">
                    {indexLabel}
                  </span>
                </div>
                <div className="flex flex-col gap-space-sm">
                  <h3 className="font-sora text-headline-sm font-semibold tracking-[-0.01em] text-on-surface">
                    {quiz.title}
                  </h3>
                  <p className="font-body-md text-body-md text-on-surface-variant">
                    {quiz.description}
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-space-lg">
                <div className="flex flex-wrap items-center gap-space-lg text-on-surface-variant">
                  <div className="flex items-center gap-1.5 whitespace-nowrap font-label-md text-label-md">
                    <IconHelp className="h-[18px] w-[18px] shrink-0 text-primary-container" />
                    <span className="whitespace-nowrap">{quiz.questionCount} questions</span>
                  </div>
                  <div className="flex items-center gap-1.5 whitespace-nowrap font-label-md text-label-md">
                    <IconClock className="h-[18px] w-[18px] shrink-0 text-primary-container" />
                    <span className="whitespace-nowrap">
                      {formatTimeLimit(quiz.timeLimitSeconds)} time limit
                    </span>
                  </div>
                </div>
                <div>
                  {primary && primary.href !== null ? (
                    <ButtonLink href={primary.href} className="w-full sm:w-auto">
                      <span className="whitespace-nowrap">{primary.label}</span>
                      <IconArrowRight className="h-[18px] w-[18px] shrink-0" />
                    </ButtonLink>
                  ) : primary ? (
                    <button
                      type="button"
                      disabled
                      className="inline-flex min-h-11 w-full items-center justify-center gap-space-sm rounded-[10px] bg-surface-container-high px-space-lg font-label-lg text-label-lg whitespace-nowrap text-slate-strong cursor-not-allowed sm:w-auto sm:py-3"
                    >
                      <span className="whitespace-nowrap">{primary.label}</span>
                    </button>
                  ) : null}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function Guarantees() {
  return (
    <section className="mt-space-xl">
      <div className="grid grid-cols-1 gap-gutter sm:grid-cols-2 lg:grid-cols-4">
        {guarantees.map(({ Icon, title, copy }) => (
          <div
            key={title}
            className="flex flex-row items-center gap-space-md rounded-xl bg-surface-container-low p-space-lg sm:flex-col sm:items-start sm:gap-space-sm"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-fixed text-primary">
              <Icon className="h-5 w-5" />
            </div>
            <div className="flex flex-col gap-0.5 sm:gap-space-sm">
              <h3 className="font-sora text-title-md font-semibold text-on-surface">
                {title}
              </h3>
              <p className="font-body-md text-body-md text-on-surface-variant sm:font-body-sm sm:text-body-sm">{copy}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

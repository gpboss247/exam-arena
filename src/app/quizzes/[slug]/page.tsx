import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import Badge, { type BadgeStatus } from "@/components/Badge";
import { ButtonLink } from "@/components/Button";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import {
  IconArrowLeft,
  IconArrowRight,
  IconClock,
  IconInfo,
  IconOneAttempt,
  IconShieldCheck,
} from "@/components/icons";
import { StartQuizSubmit } from "@/components/StartQuizForm";
import { startQuiz } from "@/server/attempt-actions";
import { getCurrentUser } from "@/server/auth/session-cookie";
import { formatTimeLimit, getQuizActions, getQuizBySlug, type QuizSummary } from "@/server/quizzes";
import { REFUSAL_SENTENCES } from "@/server/refusals";

export const metadata: Metadata = { title: "Quiz Overview | Exam Arena" };

// Reads the session cookie and the database, so this route must not be prerendered.
export const instant = false;

const RULES = [
  {
    title: "Finish within the time limit.",
    body: "Answers submitted after the timer ends will not be accepted. Keep track of the active session countdown at all times.",
  },
  {
    title: "Submit before time expires.",
    body: "Ensure your answers are finalized and submitted before 00:00. Unsubmitted work in the browser cannot be restored.",
  },
  {
    title: "One attempt only.",
    body: "Once started, your single attempt cannot be reset or retaken. Reloading or navigating away will not pause your clock.",
  },
  {
    title: "The server calculates your score.",
    body: "Official results are calculated and verified server-side with tamper-proof cryptographic audit timestamps.",
  },
  {
    title: "Correct answers stay hidden until the quiz closes.",
    body: "Full review will become available once the assessment window concludes to protect evaluation integrity.",
  },
];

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

export default async function QuizOverviewPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const user = await getCurrentUser();
  const quiz = await getQuizBySlug(slug, user?.id ?? null);

  if (!quiz) {
    notFound();
  }

  const actions = getQuizActions(quiz, "overview");
  const timeLimit = formatTimeLimit(quiz.timeLimitSeconds);

  // A closed quiz with no attempt explains the closure with the shared sentence.
  // Every other notice still comes from getQuizActions unchanged.
  const notice =
    quiz.attemptState === "none" && quiz.isClosed
      ? REFUSAL_SENTENCES.quizClosed
      : actions.notice;

  return (
    <>
      <Header user={user ? { displayName: user.displayName } : null} />
      <main id="main-content" tabIndex={-1} className="w-full pt-16 bg-surface min-h-[calc(100vh-4rem)]">
        <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-space-lg px-space-md py-space-xl sm:px-margin">
          <nav
            aria-label="Breadcrumb"
            className="flex min-w-0 items-center gap-space-xs font-label-md text-label-md text-on-surface-variant"
          >
            <Link href="/#quizzes" className="shrink-0 whitespace-nowrap transition-colors hover:text-primary">
              Explore Quizzes
            </Link>
            <span aria-hidden="true" className="shrink-0 text-outline-variant">
              /
            </span>
            <span className="min-w-0 truncate font-semibold text-on-surface" title={quiz.title}>
              {quiz.title}
            </span>
          </nav>

          <section className="relative w-full overflow-hidden rounded-xl bg-on-secondary-fixed text-white shadow-xl">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -right-24 h-96 w-96 rounded-full bg-primary-container/20 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-20 left-1/3 h-80 w-80 rounded-full bg-tertiary-container/15 blur-3xl"
            />

            <div className="relative z-10 flex flex-col gap-space-xl p-space-xl md:p-12">
              <div className="flex flex-wrap items-center justify-between gap-space-md">
                <span className="font-label-md text-label-md font-semibold uppercase tracking-widest text-primary-fixed-dim sm:font-label-sm sm:text-label-sm">
                  {quiz.category} Assessment
                </span>
                <Badge status={badgeFor(quiz)} />
              </div>

              <div className="flex max-w-3xl flex-col gap-space-sm">
                <h1 className="font-sora text-headline-lg-mobile font-semibold tracking-[-0.015em] text-white md:text-[36px] md:leading-[44px]">
                  {quiz.title}
                </h1>
                <p className="font-body-lg text-body-lg leading-relaxed text-secondary-fixed-dim">
                  {quiz.description}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-space-md pt-space-xs sm:grid-cols-2 lg:grid-cols-4">
                <Metric
                  Icon={IconInfo}
                  label="Total Scope"
                  value={`${quiz.questionCount} Questions`}
                />
                <Metric
                  Icon={IconClock}
                  label="Time Duration"
                  value={`${timeLimit} limit`}
                  amber
                />
                <Metric Icon={IconOneAttempt} label="Integrity Rule" value="Single attempt" />
                <Metric Icon={IconShieldCheck} label="Validation" value="Server-Side Scoring" />
              </div>
            </div>
          </section>
          <div className="flex w-full items-center gap-space-md rounded-lg bg-surface-container-low p-space-md shadow-sm">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-container/10 text-primary-container">
              <IconInfo className="h-5 w-5" />
            </div>
            <div className="flex w-full flex-col justify-between gap-space-xs sm:flex-row sm:items-center">
              <p className="font-body-md text-body-md font-medium text-on-surface">
                Correct answers are revealed only after the quiz closes.
              </p>
              <span className="font-label-md text-label-md uppercase tracking-wide text-on-surface-variant sm:font-label-sm sm:text-label-sm">
                Evaluation policy
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 items-start gap-space-lg lg:grid-cols-12">
            <div className="flex flex-col gap-space-md lg:col-span-8">
              <div className="flex items-center justify-between gap-space-sm">
                <div className="flex min-w-0 items-center gap-space-sm">
                  <span aria-hidden="true" className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-primary-container" />
                  <h2 className="font-sora text-headline-sm font-semibold text-on-surface">
                    Official Assessment Rules
                  </h2>
                </div>
                <span className="shrink-0 font-label-md text-label-md text-on-surface-variant">
                  {RULES.length} requirements
                </span>
              </div>

              <div className="flex flex-col gap-space-sm">
                {RULES.map((rule, index) => (
                  <div
                    key={rule.title}
                    className="group flex items-start gap-space-lg rounded-xl bg-surface-container-lowest p-space-lg shadow-sm transition-all hover:bg-surface-container"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-container font-sora text-headline-sm font-bold tabular-nums text-primary-container">
                      {String(index + 1).padStart(2, "0")}
                    </div>
                    <div className="flex min-w-0 flex-col gap-1">
                      <h3 className="font-sora text-title-md font-semibold text-on-surface">{rule.title}</h3>
                      <p className="font-body-md text-body-md text-on-surface-variant">{rule.body}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-space-md lg:col-span-4 lg:sticky lg:top-24">
              <div className="flex flex-col gap-space-md rounded-xl bg-surface-container-lowest p-space-lg shadow-sm">
                <p className="font-body-md text-body-md text-on-surface">
                  {user
                    ? `Signed in as ${user.displayName}. This quiz allows one attempt per person.`
                    : "You are not signed in. Sign in when you start the quiz so your attempt is linked to your account."}
                </p>
                {user &&
                quiz.attemptState === "none" &&
                !quiz.isClosed &&
                actions.primary?.label === "Start Quiz" ? (
                  // Signed-in student with no attempt: starting is a POST via a
                  // Server Action, so a prefetched link can never start a timer.
                  <form action={startQuiz}>
                    <input type="hidden" name="slug" value={quiz.slug} />
                    <StartQuizSubmit />
                  </form>
                ) : actions.primary ? (
                  <ButtonLink href={actions.primary.href ?? "#"} variant="primary" className="w-full">
                    <span className="whitespace-nowrap">{actions.primary.label}</span>
                    <IconArrowRight className="h-5 w-5 shrink-0" />
                  </ButtonLink>
                ) : null}
                {notice ? (
                  <p
                    role="status"
                    className="rounded-lg border border-danger/30 bg-danger/5 px-space-md py-2.5 font-body-md text-body-md text-danger-strong sm:font-body-sm sm:text-body-sm"
                  >
                    {notice}
                  </p>
                ) : null}
                <ButtonLink href="/#quizzes" variant="secondary" className="w-full">
                  <IconArrowLeft className="h-[18px] w-[18px] shrink-0" />
                  <span className="whitespace-nowrap">Back to Quizzes</span>
                </ButtonLink>
                <p className="flex items-start gap-space-xs font-body-md text-body-md text-on-surface-variant sm:font-body-sm sm:text-body-sm">
                  <IconClock className="mt-0.5 h-4 w-4 shrink-0" />
                  Starting this quiz begins your {timeLimit} timer immediately.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}

function Metric({
  Icon,
  label,
  value,
  amber = false,
}: {
  Icon: (props: { className?: string }) => React.JSX.Element;
  label: string;
  value: string;
  amber?: boolean;
}) {
  return (
    <div className="flex flex-col gap-space-sm rounded-lg bg-surface-container-lowest/10 p-space-md shadow-sm md:flex-row md:items-center md:gap-space-md">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-surface-container-lowest/15 text-primary-fixed">
        <Icon className="h-6 w-6" />
      </div>
      <div className="flex min-w-0 flex-col">
        <span
          className={`font-label-md text-label-md uppercase tracking-wider sm:font-label-sm sm:text-label-sm ${
            amber ? "font-semibold text-warning" : "text-secondary-fixed-dim"
          }`}
        >
          {label}
        </span>
        <span className="break-words font-sora text-title-md font-bold tabular-nums text-white">
          {value}
        </span>
      </div>
    </div>
  );
}
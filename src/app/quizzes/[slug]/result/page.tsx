import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { ButtonLink } from "@/components/Button";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import { IconArrowLeft, IconClock, IconInfo, IconShare, IconShieldCheck } from "@/components/icons";
import MinimalHeader from "@/components/MinimalHeader";
import SignInRequired from "@/components/SignInRequired";
import { getCurrentUser } from "@/server/auth/session-cookie";
import { getQuizBySlug, formatTimeLimit } from "@/server/quizzes";
import { formatDuration, getAttemptResult } from "@/server/results";

export const metadata: Metadata = { title: "Result | Exam Arena" };

// Reads the session cookie and the database, so this route must not be prerendered.
export const instant = false;

/** A thin segmented bar: one segment per question, `score` of them filled. */
function ScoreBar({ score, total }: { score: number; total: number }) {
  const safeTotal = Math.max(total, 1);
  const safeScore = Math.min(Math.max(score, 0), safeTotal);

  return (
    <div aria-hidden="true" className="mt-space-md flex w-full max-w-[320px] gap-1">
      {Array.from({ length: safeTotal }, (_, index) => (
        <span
          key={index}
          className={`h-1.5 flex-1 rounded-full ${index < safeScore ? "bg-success" : "bg-surface-container-highest"}`}
        />
      ))}
    </div>
  );
}

/**
 * The result page (design/05-results, design/mobile/05-results-mobile).
 *
 * The score is loaded here, on the server, from the database: the submission
 * action never returns it. Nothing on this page reveals which answers were
 * correct, and the review button appears only once the quiz has closed (SPEC D8).
 */
export default async function ResultPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await getCurrentUser();

  if (!user) {
    return (
      <>
        <MinimalHeader />
        <main
          id="main-content"
          tabIndex={-1}
          className="w-full pt-16 bg-surface min-h-[calc(100vh-4rem)] flex flex-col items-center justify-center"
        >
          <div className="w-full max-w-[1440px] mx-auto px-space-md sm:px-margin flex-1 flex flex-col items-center justify-center">
            <SignInRequired nextPath={`/quizzes/${slug}/result`} />
          </div>
        </main>
        <Footer />
      </>
    );
  }

  const quiz = await getQuizBySlug(slug, user.id);
  if (!quiz) {
    notFound();
  }

  if (quiz.attemptState === "none") {
    redirect(`/quizzes/${slug}`);
  }
  if (quiz.attemptState === "in_progress" || quiz.attemptState === "expired") {
    redirect(`/quizzes/${slug}/attempt`);
  }

  const result = await getAttemptResult(user.id, slug);
  if (!result) {
    notFound();
  }

  return (
    <>
      <Header user={{ displayName: user.displayName }} />
      <main id="main-content" tabIndex={-1} className="w-full pt-16 bg-background min-h-[calc(100vh-4rem)]">
        <div className="relative mx-auto w-full max-w-[1440px] overflow-hidden px-space-md py-space-xl sm:px-margin">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 h-[360px] w-[720px] -translate-x-1/2 rounded-full bg-primary-fixed/40 opacity-70 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-10 top-40 h-72 w-72 rounded-full bg-tertiary-fixed/30 opacity-50 blur-2xl"
          />

          <div className="relative mx-auto flex max-w-2xl flex-col items-center">
            <div className="mb-space-lg flex flex-col items-center text-center">
              <div className="relative mb-space-md">
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-success/15 shadow-sm">
                  <IconShieldCheck className="h-8 w-8 text-success" />
                </div>
                <div className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-surface-container-lowest shadow-sm">
                  <span aria-hidden="true" className="h-2 w-2 rounded-full bg-success" />
                </div>
              </div>
              <span className="mb-space-xs font-label-md text-label-md font-semibold uppercase tracking-widest text-on-surface-variant sm:font-label-sm sm:text-label-sm">
                Official Assessment Receipt
              </span>
              <h1 className="mb-space-xs font-headline-lg-mobile text-headline-lg-mobile tracking-tight text-charcoal sm:font-headline-lg sm:text-headline-lg">
                Assessment completed!
              </h1>
              <p className="font-body-md text-body-md text-on-surface-variant">
                Your answers have been submitted and your score is ready.
              </p>
            </div>

            <div className="relative mb-space-lg w-full overflow-hidden rounded-2xl bg-surface-container-lowest p-5 shadow-[0_4px_24px_rgba(17,24,43,0.06)] sm:p-10">
              <div className="mb-space-lg flex flex-col justify-between gap-space-sm pb-space-lg sm:flex-row sm:items-center">
                <div className="min-w-0">
                  <span className="mb-1 block font-label-md text-label-md text-on-surface-variant">
                    Assessment Module
                  </span>
                  <h2 className="truncate font-headline-sm text-headline-sm text-charcoal">
                    {result.title}
                  </h2>
                </div>
                <div className="flex shrink-0 items-center self-start sm:self-center">
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-success/15 px-3 py-1 font-label-md text-label-md text-success-strong">
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-success" />
                    Submitted
                  </span>
                </div>
              </div>

              <div className="relative mb-space-lg flex flex-col items-center justify-center rounded-xl bg-surface-container-low p-6 text-center sm:p-8">
                <div className="absolute left-4 top-4 flex items-center gap-1.5 font-label-md text-label-md text-on-surface-variant sm:font-label-sm sm:text-label-sm">
                  <IconShieldCheck className="h-4 w-4 text-primary" />
                  <span>Final Score</span>
                </div>
                <div className="my-3 flex items-baseline justify-center gap-1">
                  <span className="font-display-lg text-[60px] font-bold leading-none tracking-tight tabular-nums text-on-secondary-fixed sm:text-[76px]">
                    {result.score}
                  </span>
                  <span className="font-display-lg text-[28px] font-bold leading-none tabular-nums text-on-surface-variant/70 sm:text-[38px]">
                    /{result.total}
                  </span>
                </div>
                <ScoreBar score={result.score} total={result.total} />
                <p className="mt-space-sm font-label-md text-label-md font-semibold uppercase tracking-wider text-on-surface-variant">
                  Server-Calculated Score
                </p>
                <div className="mt-4 flex w-full items-center justify-center pt-4">
                  <div className="inline-flex items-center gap-2 rounded-full bg-surface-container-lowest px-3.5 py-1.5 shadow-sm">
                    <IconClock className="h-[18px] w-[18px] text-warning" />
                    <span className="font-label-md text-label-md text-on-surface">
                      Completed in{" "}
                      <span className="font-semibold tabular-nums text-charcoal">
                        {formatDuration(result.durationSeconds)}
                      </span>
                    </span>
                  </div>
                </div>
              </div>

              <div className="mb-space-lg">
                <h3 className="mb-space-sm font-label-md text-label-md font-semibold uppercase tracking-wider text-on-surface-variant">
                  Session Summary
                </h3>
                <div className="grid grid-cols-2 gap-2 sm:gap-3">
                  <div className="flex flex-col justify-between rounded-xl bg-surface-container-low p-3 sm:p-3.5">
                    <span className="mb-1 block font-label-md text-label-md text-on-surface-variant sm:font-label-sm sm:text-label-sm">
                      Total Questions
                    </span>
                    <span className="font-title-md text-title-md font-semibold tabular-nums text-charcoal">
                      {result.total}
                    </span>
                  </div>
                  <div className="flex flex-col justify-between rounded-xl bg-surface-container-low p-3 sm:p-3.5">
                    <span className="mb-1 block font-label-md text-label-md text-on-surface-variant sm:font-label-sm sm:text-label-sm">
                      Answered
                    </span>
                    <span className="font-title-md text-title-md font-semibold tabular-nums text-charcoal">
                      {result.answeredCount}/{result.total}
                    </span>
                  </div>
                  <div className="flex flex-col justify-between rounded-xl bg-surface-container-low p-3 sm:p-3.5">
                    <span className="mb-1 block font-label-md text-label-md text-on-surface-variant sm:font-label-sm sm:text-label-sm">
                      Time Limit
                    </span>
                    <span className="font-title-md text-title-md font-semibold tabular-nums text-charcoal">
                      {formatTimeLimit(quiz.timeLimitSeconds)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3 rounded-xl bg-surface-container-low p-4">
                <IconInfo className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                <div className="flex min-w-0 flex-1 flex-col gap-space-sm sm:flex-row sm:items-center sm:justify-between">
                  <p className="font-body-md text-body-md text-charcoal sm:font-body-sm sm:text-body-sm">
                    Answer review will become available when this quiz officially closes.
                  </p>
                  {result.isClosed ? (
                    <ButtonLink
                      href={`/quizzes/${result.slug}/review`}
                      variant="primary"
                      className="w-full shrink-0 self-start sm:order-2 sm:w-auto sm:self-auto"
                    >
                      <IconShieldCheck className="h-[18px] w-[18px]" />
                      <span>Review answers</span>
                    </ButtonLink>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="flex w-full flex-col-reverse items-center justify-center gap-space-md sm:flex-row">
              <ButtonLink href="/#quizzes" variant="secondary" className="w-full sm:w-auto">
                <IconArrowLeft className="h-[18px] w-[18px]" />
                <span>Back to Quizzes</span>
              </ButtonLink>
              <ButtonLink href={`/r/${result.shareToken}`} variant="primary" className="w-full sm:w-auto">
                <IconShare className="h-[18px] w-[18px]" />
                <span>Share My Result</span>
              </ButtonLink>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}

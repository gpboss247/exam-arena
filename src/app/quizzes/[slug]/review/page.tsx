import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ButtonLink } from "@/components/Button";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import {
  IconArrowLeft,
  IconArrowRight,
  IconCircleCheck,
  IconCircleX,
  IconInfo,
  IconLock,
  IconShieldCheck,
} from "@/components/icons";
import MinimalHeader from "@/components/MinimalHeader";
import SignInRequired from "@/components/SignInRequired";
import { getAnswerReview, type AnswerReview } from "@/server/answer-review";
import { getCurrentUser } from "@/server/auth/session-cookie";
import { getQuizBySlug } from "@/server/quizzes";
import { REFUSAL_SENTENCES } from "@/server/refusals";

export const metadata: Metadata = { title: "Answer Review | Exam Arena" };

// Reads the session cookie and the database, so this route must not be prerendered.
export const instant = false;

type ReviewQuestion = AnswerReview["questions"][number];

/** "Correct", "Incorrect" or "Not answered": text plus icon, never colour alone. */
function StatusMark({ question }: { question: ReviewQuestion }) {
  if (question.yourAnswer === null) {
    return (
      <span className="inline-flex items-center gap-space-xs rounded-full bg-danger/10 px-space-md py-1.5 text-[#b52a36]">
        <IconCircleX className="h-[18px] w-[18px]" />
        <span className="font-label-lg text-label-lg font-bold">Not answered</span>
      </span>
    );
  }

  if (question.wasCorrect) {
    return (
      <span className="inline-flex items-center gap-space-xs rounded-full bg-success/10 px-space-md py-1.5 text-success-strong">
        <IconCircleCheck className="h-[18px] w-[18px]" />
        <span className="font-label-lg text-label-lg font-bold">Correct</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-space-xs rounded-full bg-danger/10 px-space-md py-1.5 text-[#b52a36]">
      <IconCircleX className="h-[18px] w-[18px]" />
      <span className="font-label-lg text-label-lg font-bold">Incorrect</span>
    </span>
  );
}

/** The student's choice; unanswered reads "No answer submitted". */
function YourAnswer({ question }: { question: ReviewQuestion }) {
  const answered = question.yourAnswer !== null;

  return (
    <div
      className={`flex flex-col gap-space-xs rounded-lg p-space-md ${
        answered ? "bg-surface-container-low" : "bg-danger/10"
      }`}
    >
      <span className="font-label-md text-label-md font-semibold uppercase tracking-wider text-on-surface-variant sm:font-label-sm sm:text-label-sm">
        Your Answer
      </span>
      <div className="flex items-start gap-space-sm pt-1">
        <div
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
            question.wasCorrect ? "bg-success/15 text-success-strong" : "bg-danger/20 text-[#b52a36]"
          }`}
        >
          {question.wasCorrect ? (
            <IconCircleCheck className="h-4 w-4" />
          ) : (
            <IconCircleX className="h-4 w-4" />
          )}
        </div>
        <span
          className={`min-w-0 break-words bg-surface-container-lowest px-2 py-0.5 font-body-md text-body-md font-semibold ${
            answered ? "text-on-surface" : "text-[#b52a36]"
          }`}
        >
          {question.yourAnswer ?? "No answer submitted"}
        </span>
      </div>
    </div>
  );
}

/** The official answer key for this question. */
function CorrectAnswer({ question }: { question: ReviewQuestion }) {
  return (
    <div className="flex flex-col gap-space-xs rounded-lg bg-success/10 p-space-md">
      <span className="font-label-md text-label-md font-semibold uppercase tracking-wider text-success-strong sm:font-label-sm sm:text-label-sm">
        Correct Answer
      </span>
      <div className="flex items-start gap-space-sm pt-1">
        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-success/20 text-success-strong">
          <IconCircleCheck className="h-4 w-4" />
        </div>
        <span className="min-w-0 break-words bg-surface-container-lowest px-2 py-0.5 font-body-md text-body-md font-semibold text-on-surface">
          {question.correctAnswer}
        </span>
      </div>
    </div>
  );
}

/**
 * The explanation for this question, shown only when one exists. The text
 * arrives solely through `getAnswerReview`, whose SQL returns nothing unless
 * this user's attempt is submitted and the quiz has closed.
 */
function Explanation({ question }: { question: ReviewQuestion }) {
  if (question.explanation === null || question.explanation.trim().length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-space-xs rounded-lg bg-surface-container-low p-space-md">
      <span className="font-label-md text-label-md font-semibold uppercase tracking-wider text-on-surface-variant sm:font-label-sm sm:text-label-sm">
        Explanation
      </span>
      <p className="break-words font-body-md text-body-md text-on-surface">
        {question.explanation}
      </p>
    </div>
  );
}

/**
 * One question card (design/09): number, status, prompt, the two panels and the
 * explanation where one exists. `total` only feeds the "Question N of M" label
 * and is the number of questions actually in this review.
 */
function QuestionCard({ question, total }: { question: ReviewQuestion; total: number }) {
  return (
    <article className="flex w-full flex-col gap-space-md rounded-xl bg-surface-container-lowest p-space-lg shadow-[0_4px_20px_rgba(17,24,43,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-space-md">
        <span className="font-headline-sm text-headline-sm font-bold tabular-nums text-on-surface">
          Question {question.number} of {total}
        </span>
        <StatusMark question={question} />
      </div>

      <p className="break-words font-body-lg text-body-lg font-medium text-on-surface">{question.text}</p>

      <div className="grid grid-cols-1 gap-space-md pt-space-xs md:grid-cols-2">
        <YourAnswer question={question} />
        <CorrectAnswer question={question} />
      </div>

      <Explanation question={question} />
    </article>
  );
}

/** The available state: design/09-answer-review, responsive for small screens. */
function AvailableReview({
  review,
  slug,
  displayName,
}: {
  review: AnswerReview;
  slug: string;
  displayName: string;
}) {
  return (
    <>
      <Header user={{ displayName }} />
      <main id="main-content" tabIndex={-1} className="w-full pt-16 bg-surface min-h-[calc(100vh-4rem)]">
        <div className="w-full bg-secondary-container/40">
          <div className="mx-auto flex max-w-[1440px] items-center gap-space-sm px-space-md py-space-sm sm:px-margin">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10">
              <IconLock className="h-[18px] w-[18px] text-primary" />
            </div>
            <p className="font-body-md text-body-md text-on-surface">
              This quiz is now closed. Correct answers are available for review.
            </p>
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-space-lg px-space-md py-space-lg sm:px-margin">
          <section className="flex w-full flex-col justify-between gap-space-lg rounded-xl bg-surface-container-lowest p-space-lg shadow-[0_4px_20px_rgba(17,24,43,0.04)] md:flex-row md:items-center md:p-space-xl">
            <div className="flex max-w-2xl flex-col gap-space-sm">
              <span className="inline-flex w-fit max-w-full items-center gap-space-xs rounded-full bg-secondary-fixed px-space-sm py-1 font-label-md text-label-md text-on-secondary-fixed sm:font-label-sm sm:text-label-sm">
                <IconLock className="h-[14px] w-[14px] shrink-0" />
                Quiz Closed • Review Mode
              </span>
              <h1 className="font-headline-lg-mobile text-headline-lg-mobile tracking-tight text-on-surface sm:font-headline-lg sm:text-headline-lg">
                {review.title}
              </h1>
              <div className="flex flex-wrap items-center gap-space-sm pt-space-xs">
                <div className="flex items-center gap-space-xs rounded-lg bg-surface-container px-space-md py-space-xs">
                  <span className="font-label-md text-label-md text-on-surface">
                    {review.questionCount} Questions Total
                  </span>
                </div>
              </div>
            </div>

            <div className="flex min-w-0 w-full flex-col items-start gap-space-xs rounded-xl bg-surface-container-low p-space-md sm:w-auto sm:min-w-[200px] sm:shrink-0 md:items-end">
              <span className="font-label-md text-label-md uppercase tracking-wider text-on-surface-variant">
                Final Score
              </span>
              <div className="flex items-baseline gap-1">
                <span className="font-display-lg text-display-lg font-bold tracking-tight tabular-nums text-on-surface">
                  {review.score}
                </span>
                {review.total !== null ? (
                  <span className="font-headline-md text-headline-md font-medium text-on-surface-variant">
                    / {review.total}
                  </span>
                ) : null}
              </div>
              {review.total === null ? (
                <span className="font-label-md text-label-md text-on-surface-variant sm:font-label-sm sm:text-label-sm">
                  Recorded question total not available
                </span>
              ) : null}
            </div>
          </section>

          <div className="flex flex-col gap-space-lg">
            {review.questions.map((question) => (
              <QuestionCard
                key={question.number}
                question={question}
                total={review.questionCount}
              />
            ))}
          </div>

          <div className="flex w-full flex-col items-center justify-between gap-space-md pb-space-xl pt-space-md sm:flex-row">
            <ButtonLink href={`/quizzes/${slug}/result`} variant="secondary" className="w-full sm:w-auto">
              <IconArrowLeft className="h-[18px] w-[18px]" />
              <span>Back to result</span>
            </ButtonLink>
            <ButtonLink href="/#quizzes" variant="primary" className="w-full sm:w-auto">
              <span>Back to Quizzes</span>
              <IconArrowRight className="h-[18px] w-[18px]" />
            </ButtonLink>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}

/** The review is not available yet: no question, option or correctness data. */
function ReviewNotAvailable({ slug }: { slug: string }) {
  return (
    <>
      <MinimalHeader />
      <main id="main-content" tabIndex={-1} className="w-full pt-16 bg-surface min-h-[calc(100vh-4rem)] flex flex-col items-center justify-center">
        <div className="mx-auto flex w-full max-w-xl flex-col items-center px-space-md py-space-xl">
          <div className="w-full rounded-xl bg-surface-container-lowest p-space-lg text-center shadow-xl shadow-surface-dim/40 sm:p-space-xl">
            <div className="mx-auto mb-space-lg flex h-14 w-14 items-center justify-center rounded-full bg-secondary-container/60 text-primary">
              <IconInfo className="h-7 w-7" />
            </div>
            <h1 className="mb-space-xl font-headline-md text-headline-md text-on-surface">
              {REFUSAL_SENTENCES.reviewNotAvailable}
            </h1>
            <div className="flex flex-col items-center justify-center gap-space-md sm:flex-row">
              <ButtonLink href={`/quizzes/${slug}/result`} variant="primary" className="w-full sm:w-auto">
                <IconShieldCheck className="h-[18px] w-[18px]" />
                <span>Back to result</span>
              </ButtonLink>
              <Link
                href="/#quizzes"
                className="font-label-lg text-label-lg text-primary transition-colors hover:text-primary-container"
              >
                Back to Quizzes
              </Link>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}

/**
 * Answer review (design/09-answer-review). Correct answers reach the browser
 * only through `getAnswerReview`, whose SQL returns nothing unless this user's
 * attempt is submitted and the quiz has closed. This page adds the friendly
 * states around that single gate and never reads correctness data itself.
 */
export default async function ReviewPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await getCurrentUser();

  if (!user) {
    return (
      <>
        <MinimalHeader />
        <main id="main-content" tabIndex={-1} className="w-full pt-16 bg-surface min-h-[calc(100vh-4rem)] flex flex-col items-center justify-center">
          <div className="w-full max-w-[1440px] mx-auto px-space-md sm:px-margin flex-1 flex flex-col items-center justify-center">
            <SignInRequired nextPath={`/quizzes/${slug}/review`} />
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

  // No attempt: the overview explains and offers the start button. In progress
  // or expired: the attempt route owns those states.
  if (quiz.attemptState === "none") {
    redirect(`/quizzes/${slug}`);
  }
  if (quiz.attemptState === "in_progress" || quiz.attemptState === "expired") {
    redirect(`/quizzes/${slug}/attempt`);
  }

  const result = await getAnswerReview(user.id, slug);
  if (result.status === "not_found") {
    notFound();
  }
  if (result.status === "not_available") {
    return <ReviewNotAvailable slug={slug} />;
  }

  return <AvailableReview review={result.review} slug={slug} displayName={user.displayName} />;
}

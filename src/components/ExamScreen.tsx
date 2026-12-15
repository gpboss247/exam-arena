"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import type { RefObject } from "react";

import { Button } from "@/components/Button";
import {
  IconArrowLeft,
  IconArrowRight,
  IconCircleCheck,
  IconClock,
  IconInfo,
  IconShieldCheck,
} from "@/components/icons";
import Logo from "@/components/Logo";
import { buildInitials } from "@/server/auth/validation";
import type { ExamData, ExamQuestion } from "@/server/attempts";
import { submitQuiz } from "@/server/submit-actions";

/**
 * The active quiz screen (design/03-active-quiz, design/04-submit-confirmation).
 *
 * Receives only the data from getExamData: question and option text, positions
 * and the server's `secondsRemaining`. No field here can reveal which option is
 * correct. Answers live in client state and are mirrored to localStorage so a
 * refresh keeps them; nothing else is stored.
 *
 * The server alone decides whether a submission is accepted (SPEC D6, D7). The
 * client sends the selected (questionId, optionId) pairs and never a score.
 */

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];

/**
 * SPEC D7: the client submits automatically when the displayed time reaches this
 * many seconds, because a request needs time to reach the server. The server
 * never adds a grace period: it still refuses anything past the database
 * deadline. A manual submit is not affected.
 */
const AUTO_SUBMIT_LEAD_SECONDS = 8;

type Answers = Record<string, string>;

/** One answer as the submission service expects it. */
type SubmitPayloadItem = { readonly questionId: string; readonly optionId: string };

/**
 * The inline message shown when a submission could not be completed. The
 * "signed_out" wording comes from the phase specification (section 4).
 */
type SubmitNotice = "signed_out" | "invalid_answers" | "failed" | null;

function storageKey(attemptId: string): string {
  return `exam-arena:attempt:${attemptId}`;
}

/** mm:ss with tabular numerals, e.g. 900 -> "15:00". */
function formatRemaining(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/**
 * Keep only stored entries whose question id exists and whose option id belongs
 * to that same question. Stored data is never trusted.
 */
function restoreAnswers(raw: string | null, questions: ExamQuestion[]): Answers {
  if (!raw) {
    return {};
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return {};
  }

  const restored: Answers = {};
  for (const question of questions) {
    const value = (parsed as Record<string, unknown>)[question.id];
    if (typeof value === "string" && question.options.some((option) => option.id === value)) {
      restored[question.id] = value;
    }
  }
  return restored;
}

function writeAnswers(attemptId: string, answers: Answers): void {
  try {
    window.localStorage.setItem(storageKey(attemptId), JSON.stringify(answers));
  } catch {
    // Storage unavailable or full: answers keep working in memory.
  }
}

function readAnswers(attemptId: string): string | null {
  try {
    return window.localStorage.getItem(storageKey(attemptId));
  } catch {
    return null;
  }
}

/** Remove the saved answers for one attempt (only on a finished or refused attempt). */
function removeAnswers(attemptId: string): void {
  try {
    window.localStorage.removeItem(storageKey(attemptId));
  } catch {
    // Storage unavailable: nothing to remove.
  }
}

export default function ExamScreen({
  exam,
  displayName,
}: {
  exam: ExamData;
  displayName: string;
}) {
  const { questions, attemptId, secondsRemaining, title, slug } = exam;
  const router = useRouter();

  // One complete answer map: restored answers plus any answer chosen in this
  // session. It starts empty so the server render and the first client render
  // match; the stored answers are merged in after mounting.
  const [answers, setAnswers] = useState<Answers>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [remaining, setRemaining] = useState(secondsRemaining);
  // Locked from the automatic-submit moment until the server answers.
  const [locked, setLocked] = useState(false);
  // Drives "Time is almost up. Submitting your answers…" only.
  const [autoSubmitting, setAutoSubmitting] = useState(false);
  const [submitNotice, setSubmitNotice] = useState<SubmitNotice>(null);
  const [isSubmitting, startSubmitTransition] = useTransition();
  // Screen-reader announcements for the time thresholds (Part C1). Only
  // "5 minutes remaining" and "1 minute remaining" are ever set here.
  const [timeAnnouncement, setTimeAnnouncement] = useState("");

  // The deadline is anchored once on mount and never reset on later renders.
  const deadlineRef = useRef<number | null>(null);
  // The latest onTimeUp, so the timer effect only depends on a primitive.
  const onTimeUpRef = useRef<() => void>(() => {});
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  // The latest answers for the submission payload. Written synchronously in the
  // answer handler and when stored answers are restored, plus by the effect below
  // after every render, which keeps the ref equal to the committed state. Refs are
  // never read or written during rendering.
  const answersRef = useRef<Answers>({});
  // Guards every submission, manual or automatic, so two requests never overlap.
  const inFlightRef = useRef(false);
  // Makes the automatic submit happen at most once. A failed one is retried by
  // the explicit "Try again" button, which is not gated by this ref.
  const autoSubmitStartedRef = useRef(false);
  // Each time threshold is announced at most once per page load.
  const announcedFiveRef = useRef(false);
  const announcedOneRef = useRef(false);
  // The question heading that receives focus after Previous, Next or an indicator.
  const questionHeadingRef = useRef<HTMLHeadingElement | null>(null);
  // The "Submit Quiz" button that opened the dialog, so focus can return to it.
  const submitButtonRef = useRef<HTMLButtonElement | null>(null);

  // Keeps answersRef equal to the committed answer state after every render
  // (including answers restored from localStorage). Reads only state and writes
  // only the ref: no setState, no request, no navigation.
  useEffect(() => {
    answersRef.current = answers;
  });

  const closeDialog = useCallback(() => {
    dialogRef.current?.close();
  }, []);

  /**
   * The single submission path. Manual submit, "Try again" and the automatic
   * submit all call this, sharing one in-flight guard so a second request can
   * never start. The payload is built now from the latest answers, in question
   * order, and only for question ids that exist in the exam data.
   *
   * The guard stays set after submitted, already_submitted, deadline_passed and
   * not_found: those outcomes navigate, and a second click during navigation
   * must not send another request. It is cleared only for the outcomes where the
   * student can retry: signed_out, invalid_answers and a thrown error.
   */
  const performSubmit = useCallback(() => {
    if (inFlightRef.current) {
      return;
    }
    inFlightRef.current = true;

    const current = answersRef.current;
    const payload: SubmitPayloadItem[] = questions.flatMap((question) => {
      const optionId = current[question.id];
      return optionId === undefined ? [] : [{ questionId: question.id, optionId }];
    });

    setSubmitNotice(null);

    startSubmitTransition(async () => {
      try {
        const result = await submitQuiz(slug, payload);

        if (result.status === "submitted" || result.status === "already_submitted") {
          // Finished: the saved answers are no longer needed. The guard stays set.
          removeAnswers(attemptId);
          router.push(`/quizzes/${result.slug}/result`);
          return;
        }

        if (result.status === "deadline_passed") {
          // Terminal: the server will never accept this attempt. Guard stays set.
          removeAnswers(attemptId);
          router.push(`/quizzes/${result.slug}/attempt`);
          return;
        }

        if (result.status === "not_found") {
          // No such quiz: navigating away. The guard stays set.
          router.push(`/quizzes/${slug}`);
          return;
        }

        // signed_out and invalid_answers keep the saved answers and allow a retry.
        inFlightRef.current = false;
        setSubmitNotice(result.status);
      } catch {
        // Thrown error or network failure: answers stay saved and the user can
        // retry, including after a failed automatic submit.
        inFlightRef.current = false;
        setSubmitNotice("failed");
      }
    });
  }, [attemptId, questions, router, slug, startSubmitTransition]);

  const onTimeUp = useCallback(() => {
    // Lock answers and navigation and submit once, guarded by a ref that the
    // retry button does not use.
    setLocked(true);
    setAutoSubmitting(true);
    dialogRef.current?.close();

    if (autoSubmitStartedRef.current) {
      return;
    }
    autoSubmitStartedRef.current = true;
    performSubmit();
  }, [performSubmit]);

  useEffect(() => {
    onTimeUpRef.current = onTimeUp;
  }, [onTimeUp]);

  // Timer: anchor once, then recompute from the wall clock. The first check is
  // scheduled (never called directly in this body), so no setState can run
  // synchronously from the effect. A page that loads with secondsRemaining at or
  // below AUTO_SUBMIT_LEAD_SECONDS therefore submits on that first callback.
  useEffect(() => {
    deadlineRef.current = Date.now() + secondsRemaining * 1000;

    const tick = () => {
      const deadline = deadlineRef.current;
      if (deadline === null) {
        return;
      }
      const next = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(next);
      if (next <= AUTO_SUBMIT_LEAD_SECONDS) {
        onTimeUpRef.current();
      }
    };

    const timeoutId = window.setTimeout(tick, 0);
    const intervalId = window.setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);

    return () => {
      window.clearTimeout(timeoutId);
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [secondsRemaining]);

  // Restore stored answers once, after mounting. This is the only mount-time
  // answer read: no other effect can write an empty map over saved answers,
  // because persistence only runs when the user changes an answer. The setter
  // runs from a microtask (never synchronously in this body), and the merge
  // keeps stored answers first so a choice made before restoration survives.
  // answersRef is kept in step with the committed map by the effect below.
  useEffect(() => {
    let cancelled = false;
    const stored = restoreAnswers(readAnswers(attemptId), questions);

    queueMicrotask(() => {
      if (!cancelled) {
        setAnswers((current) => ({ ...stored, ...current }));
        answersRef.current = { ...stored, ...answersRef.current };
      }
    });

    return () => {
      cancelled = true;
    };
  }, [attemptId, questions]);

  /**
   * Announce the time thresholds once each, after any render where the value
   * changed. Only the nearest un-announced threshold is announced, so a page
   * that loads already past one of them speaks only that one. Reads and writes
   * only announcement refs and the announcement string: the timer, the answer
   * state and the submission are untouched.
   */
  useEffect(() => {
    let next: string | null = null;

    if (remaining <= 60 && !announcedOneRef.current) {
      announcedOneRef.current = true;
      announcedFiveRef.current = true;
      if (remaining > 0) {
        next = "1 minute remaining";
      }
    } else if (remaining <= 300 && !announcedFiveRef.current) {
      next = "5 minutes remaining";
    }

    if (next === null) {
      return;
    }

    // Set after a microtask so no state update runs synchronously in this body.
    queueMicrotask(() => {
      if (next === "5 minutes remaining") {
        announcedFiveRef.current = true;
      }
      setTimeAnnouncement(next);
    });
  }, [remaining]);

  const total = questions.length;
  const answeredCount = questions.filter((question) => answers[question.id] !== undefined).length;
  const unansweredCount = total - answeredCount;
  const currentQuestion = questions[currentIndex];
  const selectedOptionId = currentQuestion ? answers[currentQuestion.id] : undefined;
  const isLastQuestion = currentIndex >= total - 1;
  const isUrgent = remaining < 60;
  const progressPercent = total > 0 ? Math.round((answeredCount / total) * 100) : 0;

  const selectAnswer = (questionId: string, optionId: string) => {
    if (locked) {
      return;
    }
    // Merge the stored map, the current map and the new choice, then persist the
    // complete result. Both the calculation and the write happen in this event
    // handler, never inside a state updater, so the updater stays pure. The ref
    // is updated here too, so a submission started before the next render still
    // sends this choice.
    const next = {
      ...restoreAnswers(readAnswers(attemptId), questions),
      ...answers,
      [questionId]: optionId,
    };

    answersRef.current = next;
    setAnswers(next);
    writeAnswers(attemptId, next);
  };

  /** Move focus to the new question heading, once, after the update commits. */
  const focusQuestionHeadingAfterUpdate = () => {
    window.requestAnimationFrame(() => {
      questionHeadingRef.current?.focus();
    });
  };

  const goToQuestion = (index: number) => {
    if (locked) {
      return;
    }
    setCurrentIndex(Math.min(Math.max(index, 0), Math.max(total - 1, 0)));
    focusQuestionHeadingAfterUpdate();
    // Bring the new question into view on small screens. Reduced-motion users
    // get an instant jump instead of a smooth scroll.
    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  };

  /**
   * Indicator clicks move keyboard focus to the question heading (Part C2), but
   * only when the question actually changes, and respect the locked state.
   */
  const onIndicatorClick = (index: number) => {
    if (locked || index === currentIndex) {
      return;
    }
    goToQuestion(index);
  };

  const openSubmitDialog = () => {
    dialogRef.current?.showModal();
  };

  /**
   * When the dialog closes, put focus back on the button that opened it, so
   * keyboard users do not land at the top of the page. The automatic-submit
   * path closes the dialog itself and announces through the status region.
   */
  const handleDialogClose = () => {
    if (autoSubmitting) {
      return;
    }
    submitButtonRef.current?.focus();
  };

  const signInHref = `/sign-in?next=${encodeURIComponent(`/quizzes/${slug}/attempt`)}`;

  return (
    <div className="flex min-h-screen flex-col bg-navy">
      <ExamHeader title={title} remaining={remaining} isUrgent={isUrgent} displayName={displayName} />

      <main id="main-content" tabIndex={-1} className="flex-1">
        <section className="w-full bg-navy px-space-md py-space-lg pb-24 text-white sm:px-margin sm:py-space-xl">
          <div className="mx-auto flex w-full max-w-[1020px] flex-col gap-space-lg">
            <div className="flex w-full flex-col justify-between gap-space-md rounded-xl bg-deep-navy p-space-md shadow-sm md:flex-row md:items-center">
              <div className="flex min-w-0 items-center gap-space-md">
                <span
                  aria-hidden="true"
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${locked ? "bg-danger" : "bg-info"}`}
                />
                <div className="flex min-w-0 flex-col">
                  <span className="font-label-md text-label-md uppercase tracking-wider text-secondary-fixed-dim sm:font-label-sm sm:text-label-sm">
                    {locked ? "Session ended" : "Assessment in Session"}
                  </span>
                  <h1 className="truncate font-title-md text-title-md font-semibold text-white">
                    {title}
                  </h1>
                </div>
              </div>

              <div
                role="timer"
                aria-label="Time remaining"
                className={`flex items-center gap-space-xs rounded-full border px-space-md py-1 transition-colors duration-300 motion-reduce:transition-none ${
                  isUrgent
                    ? "border-danger/50 bg-danger/15 text-white"
                    : "border-warning/40 bg-warning/15 text-warning"
                }`}
              >
                <IconClock className="h-[18px] w-[18px]" />
                <span className="font-label-md text-label-md uppercase tracking-wide opacity-80 sm:font-label-sm sm:text-label-sm">
                  Remaining:
                </span>
                <span className="font-label-lg text-label-lg font-bold tabular-nums">
                  {formatRemaining(remaining)}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-space-sm rounded-xl bg-deep-navy p-space-md shadow-sm">
              <div className="flex flex-col justify-between gap-space-xs sm:flex-row sm:items-center">
                <div className="flex items-baseline gap-space-xs">
                  <span
                    aria-live="polite"
                    className="font-headline-sm text-headline-sm font-semibold text-white"
                  >
                    Question {Math.min(currentIndex + 1, total)} of {total}
                  </span>
                  <span className="font-label-md text-label-md text-secondary-fixed-dim">· Single Choice</span>
                </div>
                <div className="flex items-center gap-space-sm">
                  <span className="font-label-md text-label-md text-secondary-fixed-dim sm:font-label-sm sm:text-label-sm">Overall Completion:</span>
                  <span className="font-label-lg text-label-lg font-semibold tabular-nums text-info">
                    {progressPercent}%
                  </span>
                </div>
              </div>

              <div className="h-1.5 w-full overflow-hidden rounded-full bg-navy">
                <div
                  className="h-full rounded-full bg-info transition-all duration-500 ease-out motion-reduce:transition-none"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              <div className="flex flex-col gap-2 pt-space-xs lg:flex-row lg:items-center lg:justify-between">
                {/* Mobile: two rows of five 36px indicators. From sm: one row of ten. */}
                <div className="grid grid-cols-5 gap-2 sm:grid-cols-10 sm:gap-1.5">
                  {questions.map((question, index) => {
                    const answered = answers[question.id] !== undefined;
                    const current = index === currentIndex;
                    const state = answered ? "answered" : "unanswered";
                    const label = current
                      ? `Question ${index + 1}, current, ${state}`
                      : `Question ${index + 1}, ${state}`;

                    return (
                      <button
                        key={question.id}
                        type="button"
                        onClick={() => onIndicatorClick(index)}
                        aria-label={label}
                        aria-current={current ? "step" : undefined}
                        disabled={locked}
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg font-label-md text-label-md transition-all motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-fixed-dim disabled:cursor-not-allowed disabled:opacity-60 lg:h-8 lg:w-8 ${
                          current
                            ? "border-2 border-primary-container bg-navy font-bold text-white ring-2 ring-primary-container/40"
                            : answered
                              ? "bg-primary-container font-semibold text-white shadow-sm hover:brightness-110"
                              : "border border-outline-variant/40 bg-deep-navy text-secondary-fixed-dim hover:border-outline-variant"
                        }`}
                      >
                        {answered ? <IconCircleCheck className="h-4 w-4" /> : index + 1}
                      </button>
                    );
                  })}
                </div>

                <div className="hidden items-center gap-space-md font-label-sm text-label-sm text-secondary-fixed-dim lg:flex">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-primary-container" /> Answered
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm border border-primary-container bg-navy" />{" "}
                    Current
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm border border-outline-variant/40 bg-deep-navy" />{" "}
                    Unanswered
                  </span>
                </div>
              </div>
            </div>

            {currentQuestion ? (
              <QuestionCard
                question={currentQuestion}
                questionNumber={currentIndex + 1}
                totalQuestions={total}
                selectedOptionId={selectedOptionId}
                disabled={locked}
                onSelect={selectAnswer}
                headingRef={questionHeadingRef}
              />
            ) : null}

            <div
              role="status"
              aria-live="polite"
              className={`flex items-center gap-space-sm rounded-xl px-space-md py-3 ${
                locked
                  ? "border border-danger/40 bg-danger/15 text-white"
                  : "border border-outline-variant/30 bg-deep-navy text-secondary-fixed-dim"
              }`}
            >
              {locked ? (
                <>
                  <IconClock className="h-[18px] w-[18px] shrink-0" />
                  <span className="font-label-lg text-label-lg">
                    {autoSubmitting
                      ? "Time is almost up. Submitting your answers…"
                      : "Time is up. Your answers can no longer be changed."}
                  </span>
                </>
              ) : (
                <>
                  <IconInfo className="h-[18px] w-[18px] shrink-0" />
                  <span className="font-body-md text-body-md sm:font-body-sm sm:text-body-sm">
                    Selections are saved in this browser as you answer.. Responses remain confidential until final
                    submission.
                  </span>
                </>
              )}
            </div>

            <div className="grid w-full grid-cols-2 gap-space-md pt-space-xs sm:flex sm:flex-wrap sm:items-center sm:justify-between">
              <button
                type="button"
                ref={submitButtonRef}
                onClick={openSubmitDialog}
                disabled={locked}
                className="col-span-2 inline-flex min-h-11 w-full items-center justify-center gap-space-xs rounded-lg border border-info/40 bg-transparent px-space-lg font-label-lg text-label-lg whitespace-nowrap text-tertiary-fixed-dim transition-all hover:border-info hover:bg-info/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-fixed-dim disabled:cursor-not-allowed disabled:opacity-50 sm:order-2 sm:w-auto"
              >
                <IconShieldCheck className="h-[18px] w-[18px]" />
                <span>Submit Quiz</span>
              </button>

              <button
                type="button"
                onClick={() => goToQuestion(currentIndex - 1)}
                disabled={locked || currentIndex === 0}
                className="inline-flex min-h-11 items-center justify-center gap-space-xs rounded-lg border border-outline-variant/50 bg-transparent px-space-lg font-label-lg text-label-lg whitespace-nowrap text-secondary-fixed-dim transition-all hover:border-secondary-fixed-dim hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-fixed-dim disabled:cursor-not-allowed disabled:opacity-50 sm:order-1"
              >
                <IconArrowLeft className="h-5 w-5" />
                <span>Previous</span>
              </button>

              <button
                type="button"
                onClick={() => goToQuestion(currentIndex + 1)}
                disabled={locked || isLastQuestion}
                className="inline-flex min-h-11 items-center justify-center gap-space-xs rounded-lg bg-primary-container px-space-xl font-label-lg text-label-lg font-semibold whitespace-nowrap text-white shadow-md transition-all hover:bg-primary active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-fixed-dim disabled:cursor-not-allowed disabled:opacity-50 sm:order-3"
              >
                <span>Next</span>
                <IconArrowRight className="h-5 w-5" />
              </button>
            </div>

            {submitNotice !== null ? (
              <div
                role="alert"
                className="flex flex-col gap-space-xs rounded-xl border border-outline-variant/30 bg-deep-navy px-space-md py-3 text-primary-fixed-dim"
              >
                {submitNotice === "signed_out" ? (
                  <p className="font-body-md text-body-md sm:font-body-sm sm:text-body-sm">
                    Your session has ended. Sign in again to submit. Your answers are saved in this
                    browser.{" "}
                    <Link
                      href={signInHref}
                      className="rounded-sm font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-fixed-dim"
                    >
                      Sign in
                    </Link>
                  </p>
                ) : null}
                {submitNotice === "invalid_answers" ? (
                  <p className="font-body-md text-body-md sm:font-body-sm sm:text-body-sm">
                    Some answers could not be recorded. Reload the page and try again.
                  </p>
                ) : null}
                {submitNotice === "failed" ? (
                  <>
                    <p className="font-body-md text-body-md sm:font-body-sm sm:text-body-sm">
                      Something went wrong. Check your connection and try again.
                    </p>
                    <Button
                      variant="secondary"
                      onClick={performSubmit}
                      disabled={isSubmitting}
                      className="self-start focus-visible:outline-primary-fixed-dim"
                    >
                      Try again
                    </Button>
                  </>
                ) : null}
              </div>
            ) : null}
          </div>
        </section>
      </main>

      <p className="sr-only" aria-live="polite">
        {timeAnnouncement}
      </p>

      <footer className="bg-surface-container-low py-space-md">
        <div className="mx-auto max-w-[1440px] px-space-md text-center font-body-md text-body-md text-on-surface-variant sm:px-margin sm:font-body-sm sm:text-body-sm">
          © 2026 Exam Arena. All rights reserved.
        </div>
      </footer>

      <dialog
        ref={dialogRef}
        aria-labelledby="submit-modal-title"
        onClose={handleDialogClose}
        className="m-0 h-full max-h-none w-full max-w-none border-0 bg-transparent p-4 backdrop:bg-navy/75 backdrop:backdrop-blur-sm"
      >
        <div className="mx-auto flex min-h-full max-w-md items-center justify-center">
          <div className="flex w-full flex-col gap-5 rounded-2xl bg-surface-container-lowest p-5 text-left text-on-surface shadow-2xl sm:p-8">
            <div className="flex flex-col gap-1.5">
              <h2
                id="submit-modal-title"
                className="font-sora text-2xl font-bold tracking-tight text-charcoal"
              >
                Ready to submit?
              </h2>
              <p className="font-body-md text-body-md text-slate-strong">
                Review your progress before submitting your answers.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 border-y border-surface-container-highest py-3 sm:gap-3">
              <SummaryStat label="Total" value={total} tone="default" />
              <SummaryStat label="Answered" value={answeredCount} tone="primary" />
              <SummaryStat
                label="Unanswered"
                value={unansweredCount}
                tone={unansweredCount > 0 ? "warning" : "default"}
              />
            </div>

            {unansweredCount > 0 ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-[#92400E]">
                <IconInfo className="h-[18px] w-[18px] shrink-0 text-warning" />
                <span className="font-body-md text-body-md font-medium sm:font-body-sm sm:text-body-sm">
                  You have {unansweredCount} unanswered question{unansweredCount === 1 ? "" : "s"}.
                </span>
              </div>
            ) : null}

            <p className="font-body-md text-body-md leading-relaxed text-slate-strong">
              Submitting completes your attempt. Only one attempt is allowed per quiz.
            </p>

            <div className="flex items-center gap-3 pt-1">
              <Button
                variant="secondary"
                onClick={closeDialog}
                disabled={isSubmitting}
                className="flex-1 focus-visible:outline-primary-container"
              >
                Continue Exam
              </Button>
              <Button
                variant="primary"
                onClick={performSubmit}
                disabled={isSubmitting}
                className="flex-1 focus-visible:outline-primary-container focus-visible:outline-offset-2"
              >
                {isSubmitting ? "Submitting…" : "Submit Quiz"}
              </Button>
            </div>
          </div>
        </div>
      </dialog>
    </div>
  );
}

/** Slim exam header: shield logo, quiz title, timer pill, initials. */
function ExamHeader({
  title,
  remaining,
  isUrgent,
  displayName,
}: {
  title: string;
  remaining: number;
  isUrgent: boolean;
  displayName: string;
}) {
  return (
    <header className="sticky top-0 z-50 bg-inverse-surface text-inverse-on-surface shadow-[0_1px_8px_rgba(0,0,0,0.04)]">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-space-sm px-space-md sm:gap-gutter sm:px-margin">
        <div className="flex min-w-0 items-center gap-space-lg">
          <Logo />
          <span className="hidden truncate font-title-md text-title-md font-medium text-inverse-on-surface/90 md:inline">
            {title}
          </span>
        </div>

        <div className="flex items-center gap-space-md">
          <div
            role="timer"
            aria-label="Time remaining"
            className={`flex items-center gap-space-xs rounded-full px-space-md py-1 ${
              isUrgent ? "bg-danger/20 text-white" : "bg-secondary-container text-on-secondary-container"
            }`}
          >
            <IconClock className="h-4 w-4" />
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${isUrgent ? "bg-danger" : "bg-warning"}`}
            />
            <span className="font-label-lg text-label-lg font-bold tabular-nums">
              {formatRemaining(remaining)}
            </span>
          </div>
          <div
            aria-hidden="true"
            title={displayName}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary font-label-md text-label-md text-on-primary"
          >
            {buildInitials(displayName)}
          </div>
        </div>
      </div>
    </header>
  );
}

/** One question with four real radio inputs inside a labelled radiogroup. */
function QuestionCard({
  question,
  questionNumber,
  totalQuestions,
  selectedOptionId,
  disabled,
  onSelect,
  headingRef,
}: {
  question: ExamQuestion;
  questionNumber: number;
  totalQuestions: number;
  selectedOptionId: string | undefined;
  disabled: boolean;
  onSelect: (questionId: string, optionId: string) => void;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const groupName = `question-${question.id}`;
  const headingId = `question-${question.id}-text`;

  return (
    <div className="flex w-full flex-col gap-space-lg rounded-2xl bg-surface-container-lowest p-6 text-on-surface shadow-[0_8px_30px_rgba(0,0,0,0.28)] sm:p-8">
      <div className="flex flex-col gap-space-xs border-b border-surface-container-highest pb-space-sm">
        <div className="flex items-center justify-between gap-space-sm">
          <span className="font-label-md text-label-md font-semibold uppercase tracking-wider text-primary-container sm:font-label-sm sm:text-label-sm">
            Question {questionNumber} of {totalQuestions}
          </span>
          <span className="font-label-md text-label-md text-on-surface-variant sm:font-label-sm sm:text-label-sm">Single answer</span>
        </div>
        <h2
          ref={headingRef}
          id={headingId}
          tabIndex={-1}
          className="font-headline-sm text-headline-sm font-semibold leading-relaxed text-on-surface outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-container"
        >
          {question.text}
        </h2>
      </div>

      <fieldset
        role="radiogroup"
        aria-labelledby={headingId}
        className="flex flex-col gap-space-md"
      >
        {question.options.map((option, index) => {
          const selected = selectedOptionId === option.id;
          const letter = OPTION_LETTERS[index] ?? String(index + 1);

          return (
            <label
              key={option.id}
              data-selected={selected ? "true" : "false"}
              className="group relative flex min-h-answer cursor-pointer items-center justify-between gap-space-md rounded-xl border border-surface-container-highest bg-surface px-space-md py-3 transition-all motion-reduce:transition-none hover:border-outline-variant hover:bg-surface-container-low data-[selected=true]:border-primary-container data-[selected=true]:bg-primary-fixed/40 data-[selected=true]:ring-1 data-[selected=true]:ring-primary-container/30 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-70 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-container has-[:focus-visible]:ring-offset-2"
            >
              <input
                type="radio"
                name={groupName}
                value={option.id}
                checked={selected}
                disabled={disabled}
                onChange={() => onSelect(question.id, option.id)}
                className="sr-only"
              />
              <span className="flex min-w-0 items-center gap-space-md">
                <span
                  aria-hidden="true"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-outline transition-colors group-data-[selected=true]:border-primary"
                >
                  <span className="h-2.5 w-2.5 rounded-full bg-transparent transition-colors group-data-[selected=true]:bg-primary" />
                </span>
                <span className="flex min-w-0 items-baseline gap-space-xs">
                  <span className="font-label-lg text-label-lg font-bold text-on-surface-variant">
                    {letter}.
                  </span>
                  <span className="font-body-md text-body-md font-medium leading-normal break-words text-on-surface">
                    {option.text}
                  </span>
                </span>
              </span>
              {selected ? (
                <span className="hidden shrink-0 font-label-sm text-label-sm font-semibold uppercase tracking-wider text-primary-container sm:inline-block">
                  Selected
                </span>
              ) : null}
            </label>
          );
        })}
      </fieldset>

      <div className="flex items-center gap-space-xs pt-space-xs font-body-md text-body-md text-on-surface-variant sm:font-body-sm sm:text-body-sm">
        <IconInfo className="h-4 w-4 shrink-0" />
        <span>Selections are saved in this browser as you answer.. Responses remain confidential until final submission.</span>
      </div>
    </div>
  );
}

/** One number tile in the submit dialog. */
function SummaryStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "default" | "primary" | "warning";
}) {
  const valueClass =
    tone === "primary" ? "text-primary-container" : tone === "warning" ? "text-[#B45309]" : "text-charcoal";

  return (
    <div className="flex flex-col items-center justify-center rounded-xl bg-surface p-2 sm:p-2.5">
      <span className="whitespace-nowrap font-label-md text-label-md font-medium text-slate-strong">
        {label}
      </span>
      <span className={`font-sora text-xl font-bold tabular-nums ${valueClass}`}>{value}</span>
    </div>
  );
}

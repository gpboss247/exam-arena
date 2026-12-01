"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/Button";
import {
  IconArrowLeft,
  IconArrowRight,
  IconClock,
  IconInfo,
  IconShieldCheck,
} from "@/components/icons";
import Logo from "@/components/Logo";
import { buildInitials } from "@/server/auth/validation";
import type { ExamData, ExamQuestion } from "@/server/attempts";

/**
 * The active quiz screen (design/03-active-quiz, design/04-submit-confirmation).
 *
 * Receives only the data from getExamData: question and option text, positions
 * and the server's `secondsRemaining`. No field here can reveal which option is
 * correct. Answers live in client state and are mirrored to localStorage so a
 * refresh keeps them; nothing else is stored.
 *
 * Phase 5 does not submit: the confirm dialog's Submit button only reports that
 * submission arrives in the next phase, and the timer never makes a request.
 */

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];

type Answers = Record<string, string>;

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
export default function ExamScreen({
  exam,
  displayName,
}: {
  exam: ExamData;
  displayName: string;
}) {
  const { questions, attemptId, secondsRemaining, title } = exam;

  // One complete answer map: restored answers plus any answer chosen in this
  // session. It starts empty so the server render and the first client render
  // match; the stored answers are merged in after mounting.
  const [answers, setAnswers] = useState<Answers>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [remaining, setRemaining] = useState(secondsRemaining);
  const [timeUp, setTimeUp] = useState(false);
  const [submitNotice, setSubmitNotice] = useState(false);

  // The deadline is anchored once on mount and never reset on later renders.
  const deadlineRef = useRef<number | null>(null);
  // The one-time guard that keeps onTimeUp from running twice.
  const timeUpFiredRef = useRef(false);
  // The latest onTimeUp, so the timer effect only depends on a primitive.
  const onTimeUpRef = useRef<() => void>(() => {});
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const closeDialog = useCallback(() => {
    dialogRef.current?.close();
  }, []);

  const onTimeUp = useCallback(() => {
    if (timeUpFiredRef.current) {
      return;
    }
    timeUpFiredRef.current = true;
    setTimeUp(true);
    dialogRef.current?.close();
    // The next phase will submit from here (SPEC D7). Phase 5 makes no request.
  }, []);

  useEffect(() => {
    onTimeUpRef.current = onTimeUp;
  }, [onTimeUp]);

  // Timer: anchor once, then recompute from the wall clock on every tick and
  // when the tab becomes visible. No setState runs synchronously in this body.
  useEffect(() => {
    deadlineRef.current = Date.now() + secondsRemaining * 1000;

    const tick = () => {
      const deadline = deadlineRef.current;
      if (deadline === null) {
        return;
      }
      const next = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(next);
      if (next === 0) {
        onTimeUpRef.current();
      }
    };

    const intervalId = window.setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [secondsRemaining]);

  // Restore stored answers once, after mounting. This is the only mount-time
  // answer read: no other effect can write an empty map over saved answers,
  // because persistence only runs when the user changes an answer. The setter
  // runs from a microtask (never synchronously in this body), and the merge
  // keeps stored answers first so a choice made before restoration survives.
  useEffect(() => {
    let cancelled = false;
    const stored = restoreAnswers(readAnswers(attemptId), questions);

    queueMicrotask(() => {
      if (!cancelled) {
        setAnswers((current) => ({ ...stored, ...current }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [attemptId, questions]);

  const total = questions.length;
  const answeredCount = questions.filter((question) => answers[question.id] !== undefined).length;
  const unansweredCount = total - answeredCount;
  const currentQuestion = questions[currentIndex];
  const selectedOptionId = currentQuestion ? answers[currentQuestion.id] : undefined;
  const isLastQuestion = currentIndex >= total - 1;
  const isUrgent = remaining < 60;
  const progressPercent = total > 0 ? Math.round((answeredCount / total) * 100) : 0;

  const selectAnswer = (questionId: string, optionId: string) => {
    if (timeUp) {
      return;
    }
    // Merge the stored map, the current map and the new choice, then persist the
    // complete result. Both the calculation and the write happen in this event
    // handler, never inside a state updater, so the updater stays pure.
    const next = {
      ...restoreAnswers(readAnswers(attemptId), questions),
      ...answers,
      [questionId]: optionId,
    };

    setAnswers(next);
    writeAnswers(attemptId, next);
  };

  const goToQuestion = (index: number) => {
    if (timeUp) {
      return;
    }
    setCurrentIndex(Math.min(Math.max(index, 0), Math.max(total - 1, 0)));
    // Bring the new question into view on small screens.
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openSubmitDialog = () => {
    dialogRef.current?.showModal();
  };

  return (
    <div className="flex min-h-screen flex-col bg-navy">
      <ExamHeader title={title} remaining={remaining} isUrgent={isUrgent} displayName={displayName} />

      <main className="flex-1">
        <section className="w-full bg-navy px-space-md py-space-lg text-white sm:px-margin sm:py-space-xl">
          <div className="mx-auto flex w-full max-w-[1020px] flex-col gap-space-lg">
            <div className="flex w-full flex-col justify-between gap-space-md rounded-xl bg-deep-navy p-space-md shadow-sm md:flex-row md:items-center">
              <div className="flex min-w-0 items-center gap-space-md">
                <span
                  aria-hidden="true"
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${timeUp ? "bg-danger" : "bg-info"}`}
                />
                <div className="flex min-w-0 flex-col">
                  <span className="font-label-sm text-label-sm uppercase tracking-wider text-slate">
                    {timeUp ? "Session ended" : "Assessment in Session"}
                  </span>
                  <span className="truncate font-title-md text-title-md font-semibold text-white">
                    {title}
                  </span>
                </div>
              </div>

              <div
                className={`flex items-center gap-space-xs rounded-full border px-space-md py-1 transition-colors duration-300 ${
                  isUrgent
                    ? "border-danger/50 bg-danger/15 text-danger"
                    : "border-warning/40 bg-warning/15 text-warning"
                }`}
              >
                <IconClock className="h-[18px] w-[18px]" />
                <span className="font-label-sm text-label-sm uppercase tracking-wide opacity-80">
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
                  <span className="font-label-md text-label-md text-slate">· Single Choice</span>
                </div>
                <div className="flex items-center gap-space-sm">
                  <span className="font-label-sm text-label-sm text-slate">Overall Completion:</span>
                  <span className="font-label-lg text-label-lg font-semibold tabular-nums text-info">
                    {progressPercent}%
                  </span>
                </div>
              </div>

              <div className="h-1.5 w-full overflow-hidden rounded-full bg-navy">
                <div
                  className="h-full rounded-full bg-info transition-all duration-500 ease-out"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-space-xs">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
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
                        onClick={() => goToQuestion(index)}
                        aria-label={label}
                        aria-current={current ? "true" : undefined}
                        disabled={timeUp}
                        className={`flex h-8 w-8 items-center justify-center rounded-lg font-label-md text-label-md transition-all disabled:cursor-not-allowed disabled:opacity-60 ${
                          current
                            ? "border-2 border-primary-container bg-navy font-bold text-white ring-2 ring-primary-container/40"
                            : answered
                              ? "bg-primary-container font-semibold text-white shadow-sm hover:brightness-110"
                              : "border border-outline-variant/40 bg-deep-navy text-slate hover:border-outline-variant"
                        }`}
                      >
                        {index + 1}
                      </button>
                    );
                  })}
                </div>

                <div className="hidden items-center gap-space-md font-label-sm text-label-sm text-slate lg:flex">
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
                disabled={timeUp}
                onSelect={selectAnswer}
              />
            ) : null}

            <div
              role="status"
              aria-live="polite"
              className={`flex items-center gap-space-sm rounded-xl px-space-md py-3 ${
                timeUp
                  ? "border border-danger/40 bg-danger/15 text-danger"
                  : "border border-outline-variant/30 bg-deep-navy text-slate"
              }`}
            >
              {timeUp ? (
                <>
                  <IconClock className="h-[18px] w-[18px] shrink-0" />
                  <span className="font-label-lg text-label-lg">
                    Time is up. Your answers can no longer be changed.
                  </span>
                </>
              ) : (
                <>
                  <IconInfo className="h-[18px] w-[18px] shrink-0" />
                  <span className="font-body-sm text-body-sm">
                    Selections are saved in this browser as you answer.. Responses remain confidential until final
                    submission.
                  </span>
                </>
              )}
            </div>

            <div className="flex w-full flex-wrap items-center justify-between gap-space-md pt-space-xs">
              <button
                type="button"
                onClick={() => goToQuestion(currentIndex - 1)}
                disabled={timeUp || currentIndex === 0}
                className="inline-flex items-center justify-center gap-space-xs rounded-lg border border-outline-variant/50 bg-transparent px-space-lg py-3 font-label-lg text-label-lg whitespace-nowrap text-secondary-fixed-dim transition-all hover:border-secondary-fixed-dim hover:bg-white/5 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                <IconArrowLeft className="h-5 w-5" />
                <span>Previous</span>
              </button>

              <div className="flex items-center gap-space-md">
                <button
                  type="button"
                  onClick={openSubmitDialog}
                  disabled={timeUp}
                  className="inline-flex items-center justify-center gap-space-xs rounded-lg border border-info/40 bg-transparent px-space-lg py-3 font-label-lg text-label-lg whitespace-nowrap text-tertiary-fixed-dim transition-all hover:border-info hover:bg-info/10 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <IconShieldCheck className="h-[18px] w-[18px]" />
                  <span>Submit Quiz</span>
                </button>

                <button
                  type="button"
                  onClick={() => goToQuestion(currentIndex + 1)}
                  disabled={timeUp || isLastQuestion}
                  className="inline-flex items-center justify-center gap-space-xs rounded-lg bg-primary-container px-space-xl py-3 font-label-lg text-label-lg font-semibold whitespace-nowrap text-white shadow-md transition-all hover:bg-primary active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>Next</span>
                  <IconArrowRight className="h-5 w-5" />
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-surface-container-low py-space-md">
        <div className="mx-auto max-w-[1440px] px-margin text-center font-body-sm text-body-sm text-on-surface-variant">
          © 2026 Exam Arena. All rights reserved.
        </div>
      </footer>

      <dialog
        ref={dialogRef}
        aria-labelledby="submit-modal-title"
        className="m-0 h-full max-h-none w-full max-w-none border-0 bg-transparent p-4 backdrop:bg-navy/75 backdrop:backdrop-blur-sm"
      >
        <div className="mx-auto flex min-h-full max-w-md items-center justify-center">
          <div className="flex w-full flex-col gap-5 rounded-2xl bg-surface-container-lowest p-8 text-left text-on-surface shadow-2xl">
            <div className="flex flex-col gap-1.5">
              <h2
                id="submit-modal-title"
                className="font-sora text-2xl font-bold tracking-tight text-charcoal"
              >
                Ready to submit?
              </h2>
              <p className="font-body-md text-body-md text-slate">
                Review your progress before submitting your answers.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 border-y border-surface-container-highest py-3">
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
                <span className="font-body-sm text-body-sm font-medium">
                  You have {unansweredCount} unanswered question{unansweredCount === 1 ? "" : "s"}.
                </span>
              </div>
            ) : null}

            <p className="font-body-md text-body-md leading-relaxed text-slate">
              Submitting completes your attempt. Only one attempt is allowed per quiz.
            </p>

            <div className="flex items-center gap-3 pt-1">
              <Button variant="secondary" onClick={closeDialog} className="flex-1">
                Continue Exam
              </Button>
              <Button variant="primary" onClick={() => setSubmitNotice(true)} className="flex-1">
                Submit Quiz
              </Button>
            </div>

            {submitNotice ? (
              <p role="status" className="font-body-sm text-body-sm font-medium text-primary-container">
                Submitting is added in the next phase.
              </p>
            ) : null}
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
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-gutter px-space-md sm:px-margin">
        <div className="flex min-w-0 items-center gap-space-lg">
          <Logo />
          <span className="hidden truncate font-title-md text-title-md font-medium text-inverse-on-surface/90 md:inline">
            {title}
          </span>
        </div>

        <div className="flex items-center gap-space-md">
          <div
            className={`flex items-center gap-space-xs rounded-full px-space-md py-1 ${
              isUrgent ? "bg-danger/20 text-danger" : "bg-secondary-container text-on-secondary-container"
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
}: {
  question: ExamQuestion;
  questionNumber: number;
  totalQuestions: number;
  selectedOptionId: string | undefined;
  disabled: boolean;
  onSelect: (questionId: string, optionId: string) => void;
}) {
  const groupName = `question-${question.id}`;

  return (
    <div className="flex w-full flex-col gap-space-lg rounded-2xl bg-surface-container-lowest p-6 text-on-surface shadow-[0_8px_30px_rgba(0,0,0,0.28)] sm:p-8">
      <div className="flex flex-col gap-space-xs border-b border-surface-container-highest pb-space-sm">
        <div className="flex items-center justify-between gap-space-sm">
          <span className="font-label-sm text-label-sm font-semibold uppercase tracking-wider text-primary-container">
            Question {questionNumber} of {totalQuestions}
          </span>
          <span className="font-label-sm text-label-sm text-outline">Single answer</span>
        </div>
        <h2 className="font-headline-sm text-headline-sm font-semibold leading-relaxed text-on-surface">
          {question.text}
        </h2>
      </div>

      <fieldset
        role="radiogroup"
        aria-label={`Question ${questionNumber} answer choices`}
        className="flex flex-col gap-space-md"
      >
        {question.options.map((option, index) => {
          const selected = selectedOptionId === option.id;
          const letter = OPTION_LETTERS[index] ?? String(index + 1);

          return (
            <label
              key={option.id}
              data-selected={selected ? "true" : "false"}
              className="group relative flex min-h-answer cursor-pointer items-center justify-between gap-space-md rounded-xl border border-surface-container-highest bg-surface px-space-md py-3 transition-all hover:border-outline-variant hover:bg-surface-container-low data-[selected=true]:border-primary-container data-[selected=true]:bg-primary-fixed/40 data-[selected=true]:ring-1 data-[selected=true]:ring-primary-container/30 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-70 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-container has-[:focus-visible]:ring-offset-2"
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
                  <span className="font-body-md text-body-md font-medium leading-normal text-on-surface">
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

      <div className="flex items-center gap-space-xs pt-space-xs font-body-sm text-body-sm text-outline">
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
    <div className="flex flex-col items-center justify-center rounded-xl bg-surface p-2.5">
      <span className="whitespace-nowrap font-label-md text-label-md font-medium text-slate">
        {label}
      </span>
      <span className={`font-sora text-xl font-bold tabular-nums ${valueClass}`}>{value}</span>
    </div>
  );
}

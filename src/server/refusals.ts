import type { AnswerReviewResult } from "./answer-review";
import type { StartAttemptResult } from "./attempts";
import type { SubmitAttemptResult } from "./submissions";

/**
 * Refusal sentences from one source of truth (SPEC section 5).
 *
 * These are the exact sentences the UI already showed when the server refuses an
 * action, kept here so the components and the tests share one copy. Plain
 * module: no Next.js imports and no `use server` directive. The result types
 * are imported as types only, so nothing here pulls a database client into a
 * component bundle.
 */

export const REFUSAL_SENTENCES = {
  /** Screen 07 headline: this student's attempt is already submitted. */
  alreadyCompletedHeadline: "You've already completed this quiz.",
  /** Screen 07 detail. */
  alreadyCompletedDetail:
    "Each student is allowed one attempt per quiz. Your previous attempt has already been recorded.",
  /** Screen 08 headline: the deadline passed before a submission was accepted. */
  timeUpHeadline: "Time is up.",
  /** Screen 08 detail. */
  timeUpDetail: "Your submission was not accepted because the quiz deadline has passed.",
  /** Quiz overview notice: a closed quiz refuses new attempts (SPEC D8). */
  quizClosed: "This quiz has closed and is no longer accepting attempts.",
  /** Review page notice: the review exists only after the quiz closes (SPEC D8). */
  reviewNotAvailable: "Answer review will become available when this quiz officially closes.",
} as const;

/** A refusal as the UI shows it. A single-sentence refusal has a null detail. */
export type RefusalSentence = {
  readonly headline: string;
  readonly detail: string | null;
};

export type RefusalResult = StartAttemptResult | SubmitAttemptResult | AnswerReviewResult;

/**
 * The sentence pair for a refusal status, or null when the result is not a
 * refusal. Pure function: no database, no clock, no Next.js imports.
 */
export function refusalFor(result: RefusalResult): RefusalSentence | null {
  switch (result.status) {
    case "already_used":
      // A submitted attempt is screen 07; an attempt that ran past its deadline
      // without an accepted submission is screen 08 (SPEC D5).
      if (result.reason === "expired") {
        return {
          headline: REFUSAL_SENTENCES.timeUpHeadline,
          detail: REFUSAL_SENTENCES.timeUpDetail,
        };
      }
      return {
        headline: REFUSAL_SENTENCES.alreadyCompletedHeadline,
        detail: REFUSAL_SENTENCES.alreadyCompletedDetail,
      };
    case "deadline_passed":
      return {
        headline: REFUSAL_SENTENCES.timeUpHeadline,
        detail: REFUSAL_SENTENCES.timeUpDetail,
      };
    case "quiz_closed":
      return { headline: REFUSAL_SENTENCES.quizClosed, detail: null };
    case "not_available":
      return { headline: REFUSAL_SENTENCES.reviewNotAvailable, detail: null };
    default:
      return null;
  }
}

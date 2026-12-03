import { describe, expect, test } from "vitest";

import {
  formatTimeLimit,
  getQuizActions,
  type AttemptState,
  type QuizSummary,
} from "../src/server/quizzes";

/**
 * Pure formatting and action decisions (SPEC tests 18 and 19). No database.
 * Expected values come from the existing implementation and the SPEC.
 */

describe("formatTimeLimit", () => {
  test("whole minutes keep the short label", () => {
    expect(formatTimeLimit(900)).toBe("15 min");
    expect(formatTimeLimit(720)).toBe("12 min");
  });

  test("a remainder is rendered as minutes and seconds", () => {
    expect(formatTimeLimit(750)).toBe("12:30");
  });

  test("zero is zero minutes", () => {
    expect(formatTimeLimit(0)).toBe("0 min");
  });
});

function summary(attemptState: AttemptState, isClosed: boolean): QuizSummary {
  return {
    id: "quiz-id",
    slug: "sample-quiz",
    title: "Sample Quiz",
    description: "Sample",
    category: "Sample",
    timeLimitSeconds: 900,
    questionCount: 10,
    closesAt: new Date(0),
    isClosed,
    attemptState,
    score: attemptState === "submitted" ? 7 : null,
  };
}

describe("getQuizActions: overview", () => {
  test("no attempt on an open quiz offers Start Quiz", () => {
    expect(getQuizActions(summary("none", false), "overview")).toEqual({
      primary: { label: "Start Quiz", href: "/quizzes/sample-quiz/attempt", disabled: false },
      notice: null,
    });
  });

  test("no attempt on a closed quiz explains the closure", () => {
    expect(getQuizActions(summary("none", true), "overview")).toEqual({
      primary: null,
      notice: "This quiz has closed and is no longer accepting attempts.",
    });
  });

  test("an in-progress attempt offers Resume Quiz, open or closed (SPEC test 12)", () => {
    const expected = {
      primary: { label: "Resume Quiz", href: "/quizzes/sample-quiz/attempt", disabled: false },
      notice: null,
    };
    expect(getQuizActions(summary("in_progress", false), "overview")).toEqual(expected);
    expect(getQuizActions(summary("in_progress", true), "overview")).toEqual(expected);
  });

  test("a submitted attempt offers View Result, open or closed (SPEC test 12)", () => {
    const expected = {
      primary: { label: "View Result", href: "/quizzes/sample-quiz/result", disabled: false },
      notice: null,
    };
    expect(getQuizActions(summary("submitted", false), "overview")).toEqual(expected);
    expect(getQuizActions(summary("submitted", true), "overview")).toEqual(expected);
  });

  test("an expired attempt has no primary action", () => {
    const result = getQuizActions(summary("expired", false), "overview");
    expect(result.primary).toBeNull();
    expect(result.notice).toBe(
      "Your attempt has ended. The deadline passed before a submission was accepted.",
    );
  });
});

describe("getQuizActions: lobby", () => {
  test("no attempt on an open quiz links to the overview", () => {
    expect(getQuizActions(summary("none", false), "lobby")).toEqual({
      primary: { label: "Start Quiz", href: "/quizzes/sample-quiz", disabled: false },
      notice: null,
    });
  });

  test("no attempt on a closed quiz shows a disabled Quiz Closed card", () => {
    expect(getQuizActions(summary("none", true), "lobby")).toEqual({
      primary: { label: "Quiz Closed", href: null, disabled: true },
      notice: null,
    });
  });

  test("an in-progress attempt offers Resume Quiz", () => {
    expect(getQuizActions(summary("in_progress", true), "lobby")).toEqual({
      primary: { label: "Resume Quiz", href: "/quizzes/sample-quiz/attempt", disabled: false },
      notice: null,
    });
  });

  test("a submitted attempt offers View Result", () => {
    expect(getQuizActions(summary("submitted", true), "lobby")).toEqual({
      primary: { label: "View Result", href: "/quizzes/sample-quiz/result", disabled: false },
      notice: null,
    });
  });

  test("an expired attempt offers View Details", () => {
    expect(getQuizActions(summary("expired", false), "lobby")).toEqual({
      primary: { label: "View Details", href: "/quizzes/sample-quiz", disabled: false },
      notice: null,
    });
  });
});

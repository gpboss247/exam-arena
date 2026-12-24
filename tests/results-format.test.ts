import { describe, expect, test } from "vitest";

import { evaluateResult, formatDuration } from "../src/server/results";

/**
 * Pure result helpers: no database, no clock.
 * The expected values are the ones in the phase specification.
 */

describe("formatDuration", () => {
  test("zero is 0:00", () => {
    expect(formatDuration(0)).toBe("0:00");
  });

  test("under a minute keeps the seconds padded", () => {
    expect(formatDuration(59)).toBe("0:59");
  });

  test("minutes and seconds", () => {
    expect(formatDuration(702)).toBe("11:42");
  });

  test("exactly one hour gains an hours part", () => {
    expect(formatDuration(3600)).toBe("1:00:00");
  });

  test("hours, minutes and seconds", () => {
    expect(formatDuration(3669)).toBe("1:01:09");
  });
});

/** A 15-question quiz with the approved 60% pass mark: 9 passes, 8 fails. */
describe("evaluateResult: pass/fail with a 60% pass mark on 15 questions", () => {
  test("9 correct passes", () => {
    const result = evaluateResult({
      score: 9,
      totalQuestions: 15,
      passPercentage: 60,
      answeredCount: 15,
    });
    expect(result.passFail).toBe("passed");
    expect(result.percentage).toBe(60);
  });

  test("8 correct fails", () => {
    const result = evaluateResult({
      score: 8,
      totalQuestions: 15,
      passPercentage: 60,
      answeredCount: 15,
    });
    expect(result.passFail).toBe("failed");
    expect(result.percentage).toBe(53);
  });

  test("a perfect score passes and zero fails", () => {
    expect(
      evaluateResult({ score: 15, totalQuestions: 15, passPercentage: 60, answeredCount: 15 })
        .passFail,
    ).toBe("passed");
    expect(
      evaluateResult({ score: 0, totalQuestions: 15, passPercentage: 60, answeredCount: 0 })
        .passFail,
    ).toBe("failed");
  });
});

describe("evaluateResult: the percentage is floored", () => {
  test("known values", () => {
    const cases: [number, number, number][] = [
      [9, 15, 60],
      [8, 15, 53],
      [1, 3, 33],
      [2, 3, 66],
      [0, 15, 0],
      [15, 15, 100],
    ];

    for (const [score, total, expected] of cases) {
      const result = evaluateResult({
        score,
        totalQuestions: total,
        passPercentage: 60,
        answeredCount: total,
      });
      expect(result.percentage).toBe(expected);
    }
  });

  test("the displayed percentage never exceeds the exact value", () => {
    for (const total of [3, 7, 15, 200]) {
      for (let score = 0; score <= total; score += 1) {
        const result = evaluateResult({
          score,
          totalQuestions: total,
          passPercentage: 60,
          answeredCount: total,
        });
        expect((result.percentage ?? 0) * total).toBeLessThanOrEqual(score * 100);
      }
    }
  });

  test("a failed attempt never displays at or above the pass mark", () => {
    for (const passPercentage of [50, 60, 70, 80, 100]) {
      for (const total of [3, 15, 200]) {
        for (let score = 0; score <= total; score += 1) {
          const result = evaluateResult({
            score,
            totalQuestions: total,
            passPercentage,
            answeredCount: total,
          });
          if (result.passFail === "failed") {
            expect(result.percentage ?? 0).toBeLessThan(passPercentage);
          } else {
            expect(result.percentage ?? 0).toBeGreaterThanOrEqual(passPercentage);
          }
        }
      }
    }
  });
});

describe("evaluateResult: not_recorded (legacy attempt, totalQuestions null)", () => {
  const result = evaluateResult({
    score: 2,
    totalQuestions: null,
    passPercentage: null,
    answeredCount: 3,
  });

  test("no percentage, no unanswered count, no pass/fail", () => {
    expect(result.percentage).toBeNull();
    expect(result.unansweredCount).toBeNull();
    expect(result.passFail).toBe("not_recorded");
  });

  test("the incorrect count is still derivable from answered minus score", () => {
    expect(result.incorrectCount).toBe(1);
  });
});

describe("evaluateResult: not_set (denominator known, no pass mark)", () => {
  const result = evaluateResult({
    score: 2,
    totalQuestions: 3,
    passPercentage: null,
    answeredCount: 3,
  });

  test("percentage and counts are produced, pass/fail is not", () => {
    expect(result.percentage).toBe(66);
    expect(result.unansweredCount).toBe(0);
    expect(result.incorrectCount).toBe(1);
    expect(result.passFail).toBe("not_set");
  });
});

describe("evaluateResult: not_applicable (zero-question attempt)", () => {
  const result = evaluateResult({
    score: 0,
    totalQuestions: 0,
    passPercentage: 60,
    answeredCount: 0,
  });

  test("no percentage and no pass/fail", () => {
    expect(result.percentage).toBeNull();
    expect(result.passFail).toBe("not_applicable");
  });

  test("the unanswered count is zero and the incorrect count is zero", () => {
    expect(result.unansweredCount).toBe(0);
    expect(result.incorrectCount).toBe(0);
  });
});

describe("evaluateResult: unanswered is counted separately from incorrect", () => {
  test("one correct, none wrong, two unanswered", () => {
    const result = evaluateResult({
      score: 1,
      totalQuestions: 3,
      passPercentage: 60,
      answeredCount: 1,
    });

    expect(result.incorrectCount).toBe(0);
    expect(result.unansweredCount).toBe(2);
    expect(result.passFail).toBe("failed");
    expect(result.percentage).toBe(33);
  });
});

describe("evaluateResult: the pass mark is configurable per quiz", () => {
  test("the same score passes at 50% and fails at 70%", () => {
    const base = { score: 9, totalQuestions: 15, answeredCount: 15 };

    expect(evaluateResult({ ...base, passPercentage: 50 }).passFail).toBe("passed");
    expect(evaluateResult({ ...base, passPercentage: 60 }).passFail).toBe("passed");
    expect(evaluateResult({ ...base, passPercentage: 70 }).passFail).toBe("failed");
  });
});

describe("evaluateResult: the boundary is exact integer arithmetic", () => {
  test("exactly at the pass mark passes", () => {
    // 9/15 * 100 = 900; 60 * 15 = 900.
    expect(
      evaluateResult({ score: 9, totalQuestions: 15, passPercentage: 60, answeredCount: 15 })
        .passFail,
    ).toBe("passed");
  });

  test("one point below the pass mark fails", () => {
    expect(
      evaluateResult({ score: 8, totalQuestions: 15, passPercentage: 60, answeredCount: 15 })
        .passFail,
    ).toBe("failed");
  });

  test("a rounded display percentage never contradicts the outcome", () => {
    // 119/200 = 59.5%. Rounding would show 60% (the pass mark) while failing.
    const justBelow = evaluateResult({
      score: 119,
      totalQuestions: 200,
      passPercentage: 60,
      answeredCount: 200,
    });
    expect(justBelow.passFail).toBe("failed");
    expect(justBelow.percentage).toBe(59);

    const atMark = evaluateResult({
      score: 120,
      totalQuestions: 200,
      passPercentage: 60,
      answeredCount: 200,
    });
    expect(atMark.passFail).toBe("passed");
    expect(atMark.percentage).toBe(60);
  });
});

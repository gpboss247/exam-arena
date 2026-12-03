import { describe, expect, test } from "vitest";

import { formatDuration } from "../src/server/results";

/**
 * formatDuration is a pure function: no database, no clock.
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

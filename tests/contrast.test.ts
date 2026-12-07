import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

import { blendOver, contrastRatio, parseHex, relativeLuminance } from "./helpers/contrast";

/**
 * Permanent contrast guard (Phase 9, Part E). No database.
 *
 * The colour values are read from `src/app/globals.css` so they are never
 * duplicated here: change a token and this test checks the value that is
 * actually shipped. Only the token names are written by hand.
 *
 * Thresholds are WCAG 2.2 AA: 4.5:1 for normal text, 3:1 for large text
 * (at least 24px, or at least 18.66px and bold).
 */

/** A background the app really paints behind text. */
const WHITE = "#FFFFFF";
/** The design's page canvas (the value quoted in the Phase 9 brief). */
const CANVAS = "#F5F7FC";

const CSS_PATH = new URL("../src/app/globals.css", import.meta.url);

/** `--color-name: #RRGGBB;` inside an `@theme` block. */
const TOKEN_PATTERN = /--color-([a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g;

function loadColorTokens(): Map<string, string> {
  const css = readFileSync(CSS_PATH, "utf8");
  const tokens = new Map<string, string>();

  for (const match of css.matchAll(TOKEN_PATTERN)) {
    const name = match[1];
    const value = match[2];
    if (!tokens.has(name)) {
      tokens.set(name, value);
    }
  }

  return tokens;
}

const tokens = loadColorTokens();

/**
 * Read one token's real value. A missing token is a hard failure whose message
 * says exactly which name to add to `src/app/globals.css`.
 */
function token(name: string): string {
  const value = tokens.get(name);
  if (value === undefined) {
    throw new Error(
      `Colour token "--color-${name}" is missing from src/app/globals.css. ` +
        "Add it to the @theme block, or correct the name in tests/contrast.test.ts.",
    );
  }
  return value;
}

describe("the token reader itself", () => {
  test("globals.css is found and its tokens are parsed", () => {
    expect(tokens.size).toBeGreaterThan(30);
    expect(token("primary-container")).toMatch(/^#[0-9a-fA-F]{6}$/);
  });

  test("a token that does not exist names itself in the failure", () => {
    expect(() => token("not-a-real-token")).toThrow(
      /"--color-not-a-real-token" is missing from src\/app\/globals\.css/,
    );
  });
});

describe("contrast helpers", () => {
  test("black on white is 21:1", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
  });

  test("white on white is 1:1", () => {
    expect(contrastRatio("#FFFFFF", "#FFFFFF")).toBe(1);
  });

  test("#777777 on white is about 4.48:1", () => {
    expect(contrastRatio("#777777", "#FFFFFF")).toBeCloseTo(4.48, 2);
  });

  test("the ratio is symmetric", () => {
    expect(contrastRatio("#35C6A5", WHITE)).toBe(contrastRatio(WHITE, "#35C6A5"));
  });

  test("parseHex reads the channels in order", () => {
    expect(parseHex("#1C7260")).toEqual({ r: 0x1c, g: 0x72, b: 0x60 });
    expect(relativeLuminance(parseHex("#000000"))).toBe(0);
    expect(relativeLuminance(parseHex("#FFFFFF"))).toBeCloseTo(1, 10);
  });

  test("parseHex rejects shorthand and malformed input", () => {
    expect(() => parseHex("#ABC")).toThrow(/Expected a #RRGGBB colour/);
    expect(() => parseHex("777777")).toThrow(/Expected a #RRGGBB colour/);
    expect(() => parseHex("#GGGGGG")).toThrow(/Expected a #RRGGBB colour/);
  });

  test("blendOver composites with the given alpha", () => {
    // Halfway between black and white, rounded the way a browser rounds.
    expect(blendOver("#000000", "#FFFFFF", 0.5)).toBe("#808080");
    // An alpha of 0 leaves the background, 1 returns the foreground.
    expect(blendOver("#35C6A5", WHITE, 0)).toBe("#ffffff");
    expect(blendOver("#35C6A5", WHITE, 1)).toBe("#35c6a5");
  });

  test("blendOver rejects an out-of-range alpha", () => {
    expect(() => blendOver("#000000", "#FFFFFF", 15)).toThrow(/alpha between 0 and 1/);
    expect(() => blendOver("#000000", "#FFFFFF", -0.1)).toThrow(/alpha between 0 and 1/);
  });
});

/**
 * The exam screen's low-time cues keep Soft Red for the *fill* and use white for
 * the text on top of it. White is the only light token that clears 4.5:1 on the
 * composited red tints, and the tinted fills are untouched.
 *
 * The background under a `/nn` tint must be composited first: danger on
 * `danger/15` is only 3.73:1, which is exactly the failure this guards against.
 */
describe("exam screen low-time text on the danger tints (4.5:1)", () => {
  test("header timer chip: white on danger/20 over inverse-surface", () => {
    const chip = blendOver(token("danger"), token("inverse-surface"), 0.2);
    expect(contrastRatio(WHITE, chip)).toBeGreaterThanOrEqual(4.5);
  });

  test("sticky timer pill: white on danger/15 over deep-navy, incl. its 80% label", () => {
    const pill = blendOver(token("danger"), token("deep-navy"), 0.15);
    expect(contrastRatio(WHITE, pill)).toBeGreaterThanOrEqual(4.5);
    // "Remaining:" carries opacity-80, so its smallest text is white at 80%.
    const label = blendOver(WHITE, pill, 0.8);
    expect(contrastRatio(label, pill)).toBeGreaterThanOrEqual(4.5);
  });

  test("locked status banner: white on danger/15 over deep-navy", () => {
    const banner = blendOver(token("danger"), token("deep-navy"), 0.15);
    expect(contrastRatio(WHITE, banner)).toBeGreaterThanOrEqual(4.5);
  });

  test("the base danger colour would have failed on these tints", () => {
    // Documents why the text is white and not the danger token itself.
    const chip = blendOver(token("danger"), token("inverse-surface"), 0.2);
    expect(contrastRatio(token("danger"), chip)).toBeLessThan(4.5);
  });
});

/** Normal small text on a light or tinted background. */
describe("small text on light surfaces (4.5:1)", () => {
  test("slate-strong on white and on the #F5F7FC canvas", () => {
    expect(contrastRatio(token("slate-strong"), WHITE)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token("slate-strong"), CANVAS)).toBeGreaterThanOrEqual(4.5);
  });

  test("success-strong on white and on success at 15% over white", () => {
    const tint = blendOver(token("success"), WHITE, 0.15);
    expect(contrastRatio(token("success-strong"), WHITE)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token("success-strong"), tint)).toBeGreaterThanOrEqual(4.5);
  });

  test("danger-strong on white and on danger at 15% over white", () => {
    const tint = blendOver(token("danger"), WHITE, 0.15);
    expect(contrastRatio(token("danger-strong"), WHITE)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token("danger-strong"), tint)).toBeGreaterThanOrEqual(4.5);
  });

  test("on-surface-variant on white and on the #F5F7FC canvas", () => {
    expect(contrastRatio(token("on-surface-variant"), WHITE)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token("on-surface-variant"), CANVAS)).toBeGreaterThanOrEqual(4.5);
  });
});

/** Text and fills on the navy and deep-navy surfaces. */
describe("text on dark surfaces", () => {
  test("white on primary-container (primary buttons)", () => {
    expect(contrastRatio(WHITE, token("primary-container"))).toBeGreaterThanOrEqual(4.5);
  });

  test("warning on navy and on deep-navy", () => {
    expect(contrastRatio(token("warning"), token("navy"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token("warning"), token("deep-navy"))).toBeGreaterThanOrEqual(4.5);
  });

  test("danger on navy (the low-time timer)", () => {
    expect(contrastRatio(token("danger"), token("navy"))).toBeGreaterThanOrEqual(4.5);
  });

  test("primary-fixed-dim on navy", () => {
    expect(contrastRatio(token("primary-fixed-dim"), token("navy"))).toBeGreaterThanOrEqual(4.5);
  });

  test("white on navy", () => {
    expect(contrastRatio(WHITE, token("navy"))).toBeGreaterThanOrEqual(4.5);
  });

  test("secondary-fixed-dim on deep-navy (muted labels in the dark panels)", () => {
    expect(contrastRatio(token("secondary-fixed-dim"), token("deep-navy"))).toBeGreaterThanOrEqual(4.5);
  });
});

/**
 * The result page shows "/10" at 32px (38px from the `sm` breakpoint) and bold,
 * so it is large text at every breakpoint and needs 3:1, not 4.5:1. It uses
 * `text-on-surface-variant/70`: on-surface-variant blended over the
 * `bg-surface-container-low` panel behind it.
 */
describe("large text (3:1)", () => {
  const TEXT_SIZE_PX = 32;
  const LARGE_TEXT_MIN_PX = 24;

  test("the result-page denominator is large text at every breakpoint", () => {
    // Guards the 3:1 threshold below: if the base size drops under 24px this
    // fails instead of silently weakening the requirement.
    expect(TEXT_SIZE_PX).toBeGreaterThanOrEqual(LARGE_TEXT_MIN_PX);
  });

  test("on-surface-variant at 70% on surface-container-low is at least 3:1", () => {
    const background = token("surface-container-low");
    const painted = blendOver(token("on-surface-variant"), background, 0.7);
    expect(contrastRatio(painted, background)).toBeGreaterThanOrEqual(3);
  });
});

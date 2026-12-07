/**
 * Colour contrast helpers (pure, no database, no DOM).
 *
 * Implements WCAG 2.2 relative luminance and contrast ratio:
 *   https://www.w3.org/TR/WCAG22/#dfn-relative-luminance
 *   https://www.w3.org/TR/WCAG22/#dfn-contrast-ratio
 *
 * The sRGB linearisation uses the current breakpoint of 0.04045 (W3C errata,
 * May 2021). The older 0.03928 value is not used: it is superseded, and for a
 * 6-digit hex colour the two produce different luminance because the input is
 * compared before being scaled to 0-1.
 *
 * Every function is total over its declared input and throws a plain `Error`
 * with a readable message for anything else, so a broken token or a malformed
 * hex value fails a test with a clear sentence instead of returning NaN.
 */

export type Rgb = { readonly r: number; readonly g: number; readonly b: number };

/** Matches exactly `#RRGGBB`; the leading `#` is required. */
const HEX_PATTERN = /^#([0-9a-fA-F]{6})$/;

/**
 * Parse a `#RRGGBB` string into 0-255 channels.
 *
 * Deliberately strict: no 3-digit shorthand, no named colours and no alpha.
 * `#ABC` would silently mean something different under a lenient parser, so it
 * is rejected here rather than guessed at.
 */
export function parseHex(hex: string): Rgb {
  const match = HEX_PATTERN.exec(hex);
  if (match === null) {
    throw new Error(`Expected a #RRGGBB colour, received "${hex}".`);
  }

  const digits = match[1];
  return {
    r: Number.parseInt(digits.slice(0, 2), 16),
    g: Number.parseInt(digits.slice(2, 4), 16),
    b: Number.parseInt(digits.slice(4, 6), 16),
  };
}

/** Linearise one 0-255 sRGB channel to 0-1 light intensity. */
function linearise(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function relativeLuminance({ r, g, b }: Rgb): number {
  return 0.2126 * linearise(r) + 0.7152 * linearise(g) + 0.0722 * linearise(b);
}

/** WCAG contrast ratio between two colours, 1 to 21. Symmetric. */
export function contrastRatio(firstHex: string, secondHex: string): number {
  const first = relativeLuminance(parseHex(firstHex));
  const second = relativeLuminance(parseHex(secondHex));
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Clamp a channel to an integer 0-255 and render it as two hex digits. */
function toHexChannel(value: number): string {
  const clamped = Math.min(Math.max(Math.round(value), 0), 255);
  return clamped.toString(16).padStart(2, "0");
}

/**
 * Composite `foregroundHex` at `alpha` over an opaque `backgroundHex`, the way
 * Tailwind's `/nn` colour opacity does, and return the resulting `#rrggbb`.
 *
 * Rounding to the nearest integer channel is what a browser does, so the ratio
 * computed from the result matches what is actually painted. `alpha` is limited
 * to 0-1; a real colour never needs an alpha outside that range, and a typo
 * such as `15` (meant as 15%) should fail loudly rather than produce a
 * saturated colour.
 */
export function blendOver(foregroundHex: string, backgroundHex: string, alpha: number): string {
  if (!Number.isFinite(alpha) || alpha < 0 || alpha > 1) {
    throw new Error(`Expected an alpha between 0 and 1, received "${alpha}".`);
  }

  const foreground = parseHex(foregroundHex);
  const background = parseHex(backgroundHex);

  const mix = (fg: number, bg: number) => fg * alpha + bg * (1 - alpha);

  return `#${toHexChannel(mix(foreground.r, background.r))}${toHexChannel(
    mix(foreground.g, background.g),
  )}${toHexChannel(mix(foreground.b, background.b))}`;
}

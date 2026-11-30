import { z } from "zod";

import { MAX_PASSWORD_BYTES, MIN_PASSWORD_BYTES } from "./password";

/**
 * Passwords are measured in UTF-8 bytes, not JavaScript characters, because
 * bcrypt only uses the first 72 bytes. Over-long passwords are rejected, never
 * silently truncated.
 */
function passwordByteLengthIsValid(value: string): boolean {
  const bytes = Buffer.byteLength(value, "utf8");
  return bytes >= MIN_PASSWORD_BYTES && bytes <= MAX_PASSWORD_BYTES;
}

const passwordField = z
  .string()
  .refine(passwordByteLengthIsValid, {
    message: `Password must be between ${MIN_PASSWORD_BYTES} and ${MAX_PASSWORD_BYTES} bytes.`,
  });

const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Email is too long.")
  .pipe(z.email("Enter a valid email address."));

export const signUpSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(1, "Enter your full name.")
    .max(200, "Name is too long."),
  email: emailField,
  password: passwordField,
  next: z.string().optional(),
});

export const signInSchema = z.object({
  email: emailField,
  password: z.string().min(1, "Enter your password."),
  next: z.string().optional(),
});

export type SignUpInput = z.infer<typeof signUpSchema>;
export type SignInInput = z.infer<typeof signInSchema>;

/** Normalise whitespace so "  Onaimor   Godspower " and "Onaimor Godspower" agree. */
function splitName(fullName: string): string[] {
  return fullName.trim().split(/\s+/).filter(Boolean);
}

/** "Onaimor Godspower" -> "Onaimor G."; a single word stays as it is. */
export function buildDisplayName(fullName: string): string {
  const words = splitName(fullName);
  if (words.length === 0) {
    return "";
  }
  const first = words[0];
  if (words.length === 1) {
    return first;
  }
  const lastInitial = words[words.length - 1].charAt(0).toUpperCase();
  return `${first} ${lastInitial}.`;
}

/** Initials for the header avatar: "Onaimor G." -> "OG", "Onaimor" -> "O". */
export function buildInitials(displayName: string): string {
  const words = splitName(displayName);
  if (words.length === 0) {
    return "";
  }
  if (words.length === 1) {
    return words[0].charAt(0).toUpperCase();
  }
  return (words[0].charAt(0) + words[words.length - 1].charAt(0)).toUpperCase();
}

const NEXT_ORIGIN = "https://exam-arena.internal";

/**
 * Validate a client-supplied `next` path. Only a single leading "/" with a
 * resolved origin equal to the fixed dummy origin is accepted, so protocol
 * relative ("//host"), backslash and absolute/external URLs all fall back to "/".
 */
export function safeNextPath(value: unknown): string {
  if (typeof value !== "string" || value.length === 0) {
    return "/";
  }
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return "/";
  }
  if (value.includes("\\") || /[\u0000-\u001f\u007f]/.test(value)) {
    return "/";
  }

  let resolved: URL;
  try {
    resolved = new URL(value, NEXT_ORIGIN);
  } catch {
    return "/";
  }

  if (resolved.origin !== NEXT_ORIGIN) {
    return "/";
  }

  return `${resolved.pathname}${resolved.search}${resolved.hash}`;
}

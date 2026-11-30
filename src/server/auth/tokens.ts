import { createHash, randomBytes } from "node:crypto";

/** 7 days, per SPEC.md D9 / Phase 3. */
export const SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

/** 32 random bytes as base64url: the value handed to the browser cookie only. */
export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

/** The only form of the token that is ever stored: SHA-256, hexadecimal. */
export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

import "server-only";

import { cookies } from "next/headers";
import { cache } from "react";

import { findSessionUser, type SessionUser } from "./sessions";
import { hashSessionToken } from "./tokens";

export const SESSION_COOKIE_NAME = "exam_arena_session";

function cookieOptions(expires: Date) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: process.env.NODE_ENV === "production",
    expires,
  };
}

/** Only callable from a Server Action or Route Handler. */
export async function setSessionCookie(token: string, expiresAt: Date): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, token, cookieOptions(expiresAt));
}

/** Safe to call while rendering: only reads the request cookie. */
export async function readSessionToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(SESSION_COOKIE_NAME)?.value ?? null;
}

/** Only callable from a Server Action or Route Handler. */
export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE_NAME);
}

/**
 * The signed-in user for this request, or null. Wrapped in React's cache() so
 * repeated calls during one server render share a single lookup. Components
 * only ever receive { id, fullName, displayName }.
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const token = await readSessionToken();
  if (!token) {
    return null;
  }

  return findSessionUser(hashSessionToken(token));
});

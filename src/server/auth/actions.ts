"use server";

import { Prisma } from "../../generated/prisma/client";
import { redirect } from "next/navigation";

import { hashPassword, verifyDummyPassword, verifyPassword } from "./password";
import {
  clearSessionCookie,
  readSessionToken,
  setSessionCookie,
} from "./session-cookie";
import {
  createSessionRecord,
  deleteExpiredSessionsForUser,
  deleteSessionByTokenHash,
} from "./sessions";
import { hashSessionToken } from "./tokens";
import { createUser, findUserByEmail } from "./users";
import { buildDisplayName, safeNextPath, signInSchema, signUpSchema } from "./validation";

export type AuthActionState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  values?: { fullName?: string; email?: string };
};

const DUPLICATE_EMAIL_MESSAGE = "An account with this email already exists.";
const INVALID_CREDENTIALS_MESSAGE = "Email or password is incorrect.";

function firstFieldErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? "form");
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return fieldErrors;
}

/** Start a session and record the cookie. Throws only on a database failure. */
async function startSession(userId: string): Promise<void> {
  const { token, expiresAt } = await createSessionRecord(userId);
  await setSessionCookie(token, expiresAt);
  await deleteExpiredSessionsForUser(userId);
}

export async function signUp(
  _prevState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const raw = {
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    password: formData.get("password"),
    next: formData.get("next"),
  };

  const parsed = signUpSchema.safeParse({
    fullName: typeof raw.fullName === "string" ? raw.fullName : "",
    email: typeof raw.email === "string" ? raw.email : "",
    password: typeof raw.password === "string" ? raw.password : "",
    next: typeof raw.next === "string" ? raw.next : undefined,
  });

  const values = {
    fullName: typeof raw.fullName === "string" ? raw.fullName : undefined,
    email: typeof raw.email === "string" ? raw.email : undefined,
  };
  const nextPath = safeNextPath(raw.next);

  if (!parsed.success) {
    return { fieldErrors: firstFieldErrors(parsed.error.issues), values };
  }

  const { fullName, email, password } = parsed.data;

  try {
    const existing = await findUserByEmail(email);
    if (existing) {
      return { fieldErrors: { email: DUPLICATE_EMAIL_MESSAGE }, values };
    }

    const passwordHash = await hashPassword(password);

    let userId: string;
    try {
      const user = await createUser({
        email,
        passwordHash,
        fullName,
        displayName: buildDisplayName(fullName),
      });
      userId = user.id;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        const target = error.meta?.target;
        const targets = Array.isArray(target) ? target.map(String) : [String(target ?? "")];
        if (targets.includes("email")) {
          return { fieldErrors: { email: DUPLICATE_EMAIL_MESSAGE }, values };
        }
      }
      throw error;
    }

    await startSession(userId);
  } catch {
    return { error: "Something went wrong. Please try again.", values };
  }

  // redirect() throws by design: keep it outside the try/catch above.
  redirect(nextPath);
}

export async function signIn(
  _prevState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const rawEmail = formData.get("email");
  const rawPassword = formData.get("password");
  const rawNext = formData.get("next");

  const parsed = signInSchema.safeParse({
    email: typeof rawEmail === "string" ? rawEmail : "",
    password: typeof rawPassword === "string" ? rawPassword : "",
    next: typeof rawNext === "string" ? rawNext : undefined,
  });

  const values = { email: typeof rawEmail === "string" ? rawEmail : undefined };
  const nextPath = safeNextPath(rawNext);

  if (!parsed.success) {
    const fieldErrors = firstFieldErrors(parsed.error.issues);
    // Never leak whether an account exists: a missing password is the only
    // field error worth returning, the email must look valid to reach here.
    if (fieldErrors.password) {
      return { fieldErrors: { password: fieldErrors.password }, values };
    }
    return { error: INVALID_CREDENTIALS_MESSAGE, values };
  }

  const { email, password } = parsed.data;

  try {
    const user = await findUserByEmail(email);

    if (!user) {
      await verifyDummyPassword(password);
      return { error: INVALID_CREDENTIALS_MESSAGE, values };
    }

    const matches = await verifyPassword(password, user.passwordHash);
    if (!matches) {
      return { error: INVALID_CREDENTIALS_MESSAGE, values };
    }

    await startSession(user.id);
  } catch {
    return { error: "Something went wrong. Please try again.", values };
  }

  redirect(nextPath);
}

export async function signOut(): Promise<void> {
  const token = await readSessionToken();

  if (token) {
    try {
      await deleteSessionByTokenHash(hashSessionToken(token));
    } catch {
      // Do not report success without removing the session, and never surface
      // tokens, connection strings or database details.
      throw new Error("Could not sign out. Please try again.");
    }
  }

  await clearSessionCookie();
  redirect("/");
}

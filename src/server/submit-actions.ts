"use server";

import { z } from "zod";

import { getCurrentUser } from "./auth/session-cookie";
import { submitAttempt } from "./submissions";

/**
 * The one place a submission is requested from the browser.
 *
 * Server Actions are public endpoints, so this validates its own input and
 * checks the signed-in user itself. The server alone decides whether a
 * submission is accepted (`submitAttempt`); the response never contains the
 * score, the share token or any attempt data, so nothing can be read from the
 * browser before the result page loads it from the database.
 *
 * There is no `redirect()` here: the client removes its saved answers first and
 * then navigates.
 */

export type SubmitQuizResponse =
  | { status: "submitted" | "already_submitted"; slug: string }
  | { status: "deadline_passed"; slug: string }
  | { status: "invalid_answers" }
  | { status: "signed_out" }
  | { status: "not_found" };

const slugSchema = z.string().regex(/^[a-z0-9-]{1,100}$/);

export async function submitQuiz(slug: string, answers: unknown): Promise<SubmitQuizResponse> {
  const parsed = slugSchema.safeParse(slug);
  if (!parsed.success) {
    return { status: "not_found" };
  }

  const user = await getCurrentUser();
  if (!user) {
    return { status: "signed_out" };
  }

  // `answers` is passed through untouched; the service validates its shape.
  const result = await submitAttempt(user.id, parsed.data, answers);

  // One-to-one mapping. Score, total, share token and attempt id are dropped.
  switch (result.status) {
    case "submitted":
    case "already_submitted":
      return { status: result.status, slug: result.slug };
    case "deadline_passed":
      return { status: "deadline_passed", slug: result.slug };
    case "invalid_answers":
      return { status: "invalid_answers" };
    case "not_found":
      return { status: "not_found" };
  }
}

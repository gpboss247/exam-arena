"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { startAttempt } from "./attempts";
import { getCurrentUser } from "./auth/session-cookie";

/**
 * The one place an attempt is created. A Server Action is a POST, so link
 * prefetching and page renders can never start a student's timer.
 *
 * Server Actions are public endpoints, so this validates its own input and
 * checks the signed-in user itself. `redirect()` throws by design, so it is
 * never wrapped in try/catch.
 */

const slugSchema = z.string().regex(/^[a-z0-9-]{1,100}$/);

export async function startQuiz(formData: FormData): Promise<void> {
  const parsed = slugSchema.safeParse(formData.get("slug"));
  if (!parsed.success) {
    redirect("/");
  }

  const slug = parsed.data;

  const user = await getCurrentUser();
  if (!user) {
    redirect(`/sign-in?next=${encodeURIComponent(`/quizzes/${slug}/attempt`)}`);
  }

  const result = await startAttempt(user.id, slug);

  if (result.status === "not_found") {
    redirect("/");
  }

  // Only the slug returned by the service is used, never the raw form value.
  if (result.status === "quiz_closed") {
    redirect(`/quizzes/${result.slug}`);
  }

  // started, resumed and already_used all land on the attempt page, which
  // shows the right screen for the state.
  redirect(`/quizzes/${result.slug}/attempt`);
}

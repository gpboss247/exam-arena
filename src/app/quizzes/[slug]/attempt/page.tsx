import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import ExamScreen from "@/components/ExamScreen";
import AttemptBlocked from "@/components/AttemptBlocked";
import Footer from "@/components/Footer";
import MinimalHeader from "@/components/MinimalHeader";
import SignInRequired from "@/components/SignInRequired";
import TimeExpired from "@/components/TimeExpired";
import { getExamData } from "@/server/attempts";
import { getCurrentUser } from "@/server/auth/session-cookie";
import { getQuizBySlug } from "@/server/quizzes";

export const metadata: Metadata = { title: "Active Quiz | Exam Arena" };

// Reads the session cookie and the database, so this route must not be prerendered.
export const instant = false;

/**
 * The attempt route. It never creates an attempt (SPEC D4): starting happens
 * only in the `startQuiz` Server Action, so a page render or a prefetched GET
 * cannot start a timer.
 *
 * Order matters (Phase 5, Section 5 and clarification B):
 * signed-out visitor -> sign-in screen; unknown quiz for a signed-in user -> 404.
 */
export default async function AttemptPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await getCurrentUser();

  if (!user) {
    return (
      <>
        <MinimalHeader />
        <main
          id="main-content"
          tabIndex={-1}
          className="w-full pt-16 bg-surface min-h-[calc(100vh-4rem)] flex flex-col items-center justify-center"
        >
          <div className="w-full max-w-[1440px] mx-auto px-margin flex-1 flex flex-col items-center justify-center">
            <SignInRequired nextPath={`/quizzes/${slug}/attempt`} />
          </div>
        </main>
        <Footer />
      </>
    );
  }

  const quiz = await getQuizBySlug(slug, user.id);
  if (!quiz) {
    notFound();
  }

  if (quiz.attemptState === "none") {
    // No attempt yet: the student must press Start on the overview page.
    redirect(`/quizzes/${slug}`);
  }

  if (quiz.attemptState === "in_progress") {
    const exam = await getExamData(user.id, slug);
    if (!exam) {
      // The state changed between the two reads: re-render this route, which
      // now shows the correct screen (submitted or expired).
      redirect(`/quizzes/${slug}/attempt`);
    }
    return <ExamScreen exam={exam} displayName={user.displayName} />;
  }

  if (quiz.attemptState === "submitted") {
    return <AttemptBlocked quizTitle={quiz.title} slug={slug} displayName={user.displayName} />;
  }

  return <TimeExpired quizTitle={quiz.title} displayName={user.displayName} />;
}

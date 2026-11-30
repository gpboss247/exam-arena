import type { Metadata } from "next";

import { ButtonLink } from "@/components/Button";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import MinimalHeader from "@/components/MinimalHeader";
import SignInRequired from "@/components/SignInRequired";
import { getCurrentUser } from "@/server/auth/session-cookie";

export const metadata: Metadata = { title: "My Results | Exam Arena" };

// The header renders the signed-in user, so this route must not be prerendered.
export const instant = false;

export default async function ResultsPage() {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <>
        <MinimalHeader />
        <main className="w-full pt-16 bg-surface min-h-[calc(100vh-4rem)] flex flex-col items-center justify-center">
          <div className="w-full max-w-[1440px] mx-auto px-margin flex-1 flex flex-col items-center justify-center">
            <SignInRequired nextPath="/results" />
          </div>
        </main>
        <Footer />
      </>
    );
  }

  return (
    <>
      <Header user={{ displayName: user.displayName }} />
      <main className="w-full pt-16 min-h-[calc(100vh-4rem)] bg-surface">
        <div className="mx-auto max-w-[1440px] px-margin py-space-xl">
          <h1 className="font-headline-lg text-headline-lg text-on-surface">My Results</h1>
          <p className="mt-space-sm font-body-lg text-body-lg text-on-surface-variant">
            You haven&apos;t completed a quiz yet.
          </p>
          <ButtonLink href="/#quizzes" variant="primary" className="mt-space-lg">
            Browse quizzes
          </ButtonLink>
        </div>
      </main>
      <Footer />
    </>
  );
}

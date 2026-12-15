import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SignInForm } from "@/components/AuthForms";
import Footer from "@/components/Footer";
import { IconLock } from "@/components/icons";
import MinimalHeader from "@/components/MinimalHeader";
import { getCurrentUser } from "@/server/auth/session-cookie";
import { safeNextPath } from "@/server/auth/validation";

export const metadata: Metadata = { title: "Sign In | Exam Arena" };

// Reads the session cookie to redirect signed-in users, so it must not be prerendered.
export const instant = false;

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (user) {
    redirect("/");
  }

  const params = await searchParams;
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;
  const next = safeNextPath(rawNext);

  return (
    <>
      <MinimalHeader />
      <main
        id="main-content"
        tabIndex={-1}
        className="w-full pt-16 bg-surface min-h-[calc(100vh-4rem)] flex flex-col items-center justify-center"
      >
        <div className="w-full max-w-[1440px] mx-auto px-space-md sm:px-margin flex-1 flex flex-col items-center justify-center">
          <div className="relative w-full max-w-xl mx-auto py-space-xl flex flex-col items-center">
            <div className="absolute -top-12 left-1/2 -translate-x-1/2 w-80 h-80 bg-primary/5 rounded-full blur-3xl pointer-events-none" />

            <div className="relative w-full bg-surface-container-lowest rounded-xl shadow-xl shadow-surface-dim/40 p-space-lg sm:p-space-xl flex flex-col items-center text-center">
              <div className="w-14 h-14 rounded-full bg-secondary-container/60 flex items-center justify-center text-primary mb-space-lg shadow-sm">
                <IconLock className="h-7 w-7" />
              </div>

              <span className="font-label-md text-label-md uppercase tracking-wider text-secondary mb-space-xs sm:font-label-sm sm:text-label-sm">
                Candidate Verification
              </span>

              <h1 className="font-headline-md text-headline-md text-on-surface mb-space-sm">
                Sign in to Exam Arena
              </h1>

              <p className="font-body-md text-body-md text-on-surface-variant max-w-md mb-space-xl">
                Sign in to continue to your quiz and keep your attempt linked to your student account.
              </p>

              <SignInForm next={next} />
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}

import Link from "next/link";

import { ButtonLink } from "@/components/Button";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import { IconArrowLeft, IconLock, IconShieldCheck } from "@/components/icons";

/**
 * Screen 07 (design/07-second-attempt-blocked): the user already submitted an
 * attempt on this quiz, so no new attempt was created (SPEC D5).
 * Reuses the existing Button, Footer, Header and icon set; no new colours.
 */
export default function AttemptBlocked({
  quizTitle,
  slug,
  displayName,
}: {
  quizTitle: string;
  slug: string;
  displayName: string;
}) {
  return (
    <>
      <Header user={{ displayName }} />
      <main id="main-content" tabIndex={-1} className="w-full pt-16 bg-surface min-h-[calc(100vh-4rem)]">
        <div className="mx-auto flex w-full max-w-[1440px] flex-col items-center px-space-md py-space-xl sm:px-margin">
          <div className="relative w-full max-w-xl mx-auto py-space-xl flex flex-col items-center">
            <div className="absolute -top-12 left-1/2 -translate-x-1/2 w-80 h-80 bg-primary/5 rounded-full blur-3xl pointer-events-none" />

            <div className="relative w-full bg-surface-container-lowest rounded-xl shadow-xl shadow-surface-dim/40 p-space-lg sm:p-space-xl flex flex-col items-center text-center">
              <div className="w-16 h-16 rounded-full bg-danger/10 flex items-center justify-center mb-space-lg shadow-sm">
                <div className="w-11 h-11 rounded-full bg-surface-container-lowest flex items-center justify-center shadow-inner">
                  <IconLock className="h-6 w-6 text-danger" />
                </div>
              </div>

              <span className="font-label-md text-label-md uppercase tracking-wider text-on-surface-variant mb-space-md sm:font-label-sm sm:text-label-sm">
                Attempt Limit Reached
              </span>

              <span className="font-label-lg text-label-lg font-semibold text-primary-container">
                {quizTitle}
              </span>

              <h1 className="mt-1 mb-space-sm font-headline-lg-mobile text-headline-lg-mobile font-semibold tracking-tight sm:font-headline-lg sm:text-headline-lg text-on-surface">
                You&apos;ve already completed this quiz.
              </h1>

              <p className="max-w-md mx-auto font-body-md text-body-md leading-relaxed text-on-surface-variant">
                Each student is allowed one attempt per quiz. Your previous attempt has already been
                recorded.
              </p>

              <div className="mt-space-md inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-surface-container-low text-on-surface">
                <IconShieldCheck className="h-4 w-4 shrink-0 text-secondary" />
                <span className="font-label-md text-label-md font-medium text-secondary whitespace-nowrap">
                  No new attempt was created.
                </span>
              </div>

              <div className="mt-space-lg mb-space-xl w-full flex flex-col sm:flex-row items-center justify-center gap-space-sm">
                <ButtonLink href="/#quizzes" variant="primary" className="w-full sm:w-auto">
                  <IconArrowLeft className="h-[18px] w-[18px] shrink-0" />
                  Back to Quizzes
                </ButtonLink>
                <ButtonLink
                  href={`/quizzes/${slug}/result`}
                  variant="secondary"
                  className="w-full sm:w-auto"
                >
                  View My Result
                </ButtonLink>
              </div>

              <p className="font-label-md text-label-md text-on-surface-variant sm:font-label-sm sm:text-label-sm">
                Recorded on the server. {" "}
                <Link href={`/quizzes/${slug}`} className="text-primary-container hover:underline">
                  Quiz overview
                </Link>
              </p>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}

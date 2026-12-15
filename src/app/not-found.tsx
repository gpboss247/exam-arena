import type { Metadata } from "next";

import { ButtonLink } from "@/components/Button";
import Footer from "@/components/Footer";
import { IconArrowLeft } from "@/components/icons";
import MinimalHeader from "@/components/MinimalHeader";

export const metadata: Metadata = { title: "Page Not Found | Exam Arena" };

/**
 * Global not-found page. Deliberately reads no cookies and no database so it
 * can be prerendered; it is also used later for unknown share links.
 */
export default function NotFound() {
  return (
    <>
      <MinimalHeader />
      <main
        id="main-content"
        tabIndex={-1}
        className="flex min-h-[calc(100vh-4rem)] w-full flex-col items-center justify-center bg-surface pt-16"
      >
        <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col items-center justify-center px-space-md sm:px-margin">
          <div className="relative mx-auto flex w-full max-w-xl flex-col items-center py-space-xl">
            <div className="absolute -top-12 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full bg-primary/5 blur-3xl pointer-events-none" />

            <div className="relative flex w-full flex-col items-center rounded-xl bg-surface-container-lowest p-space-lg text-center sm:p-space-xl shadow-xl shadow-surface-dim/40">
              <span className="mb-space-xs font-label-md text-label-md uppercase tracking-wider text-secondary sm:font-label-sm sm:text-label-sm">
                Assessment Not Found
              </span>

              <h1 className="mb-space-sm font-sora text-headline-md font-semibold tracking-[-0.01em] text-on-surface">
                We couldn&apos;t find that page.
              </h1>

              <p className="mb-space-xl max-w-md font-body-md text-body-md text-on-surface-variant">
                The page you are looking for does not exist, or the link may have changed.
              </p>

              <ButtonLink href="/#quizzes" variant="primary">
                <IconArrowLeft className="h-[18px] w-[18px] shrink-0" />
                Back to Quizzes
              </ButtonLink>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}

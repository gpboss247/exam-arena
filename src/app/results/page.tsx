import type { Metadata } from "next";

import { ButtonLink } from "@/components/Button";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import { IconArrowRight } from "@/components/icons";
import MinimalHeader from "@/components/MinimalHeader";
import SignInRequired from "@/components/SignInRequired";
import { getCurrentUser } from "@/server/auth/session-cookie";
import { listMyResults } from "@/server/results";

export const metadata: Metadata = { title: "My Results | Exam Arena" };

// The header renders the signed-in user, so this route must not be prerendered.
export const instant = false;

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "long",
  timeZone: "UTC",
});

export default async function ResultsPage() {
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
          <div className="w-full max-w-[1440px] mx-auto px-space-md sm:px-margin flex-1 flex flex-col items-center justify-center">
            <SignInRequired nextPath="/results" />
          </div>
        </main>
        <Footer />
      </>
    );
  }

  const results = await listMyResults(user.id);

  return (
    <>
      <Header user={{ displayName: user.displayName }} />
      <main
        id="main-content"
        tabIndex={-1}
        className="w-full pt-16 min-h-[calc(100vh-4rem)] bg-surface"
      >
        <div className="mx-auto max-w-[1440px] px-space-md py-space-xl sm:px-margin">
          <h1 className="font-headline-lg text-headline-lg text-on-surface">My Results</h1>

          {results.length === 0 ? (
            <>
              <p className="mt-space-sm font-body-lg text-body-lg text-on-surface-variant">
                You haven&apos;t completed a quiz yet.
              </p>
              <ButtonLink href="/#quizzes" variant="primary" className="mt-space-lg">
                Browse quizzes
              </ButtonLink>
            </>
          ) : (
            <ul className="mt-space-lg grid grid-cols-1 gap-space-md sm:gap-space-lg md:grid-cols-2 xl:grid-cols-3">
              {results.map((result) => (
                <li
                  key={result.slug}
                  className="flex flex-col justify-between gap-space-lg rounded-xl border border-navy/[0.08] bg-surface-container-lowest p-space-md shadow-sm transition-all duration-300 hover:shadow-xl sm:p-space-xl"
                >
                  <div className="flex flex-col gap-space-xs">
                    <h2 className="break-words font-title-md text-title-md font-semibold text-on-surface">
                      {result.title}
                    </h2>
                    <p className="font-headline-lg text-headline-lg font-bold tabular-nums text-on-secondary-fixed">
                      {result.total !== null ? `${result.score}/${result.total}` : result.score}
                    </p>
                    <p className="font-label-md text-label-md text-on-surface-variant">
                      {dateFormatter.format(result.submittedAt)}
                    </p>
                  </div>
                  <ButtonLink
                    href={`/quizzes/${result.slug}/result`}
                    variant="primary"
                    className="w-full sm:w-auto"
                  >
                    <span className="whitespace-nowrap">View Result</span>
                    <IconArrowRight className="h-5 w-5 shrink-0" />
                  </ButtonLink>
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ButtonLink } from "@/components/Button";
import Footer from "@/components/Footer";
import { IconArrowRight, IconCalendar, IconShieldCheck } from "@/components/icons";
import MinimalHeader from "@/components/MinimalHeader";
import ShareLinkControl from "@/components/ShareLinkControl";
import { getSharedResult } from "@/server/shared-results";

/**
 * Public share card (design/06-public-share-card,
 * design/mobile/06-public-share-card-mobile). Requirement R6: the link opens for
 * someone who is not signed in.
 *
 * This route is deliberately session-free: no `getCurrentUser()`, no `cookies()`,
 * no `headers()`. A visitor with no cookies and a signed-in student get exactly
 * the same page, so the page cannot leak whether a viewer is signed in.
 *
 * The metadata is static. There is no per-result metadata and no Open Graph
 * image, so nothing about the result is exposed to a crawler or a link preview.
 */

export const metadata: Metadata = {
  title: "Exam Arena result",
  description: "A result shared from Exam Arena.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

// Reads the database, so this route must not be prerendered.
export const instant = false;

// Created once at module level: the date is formatted the same way on every request.
const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "long",
  timeZone: "UTC",
});

/** The Exam Arena shield on its own. Not a link: the header already links home. */
function CardLogo() {
  return (
    <div className="flex items-center gap-space-sm">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-container text-white shadow-sm">
        <IconShieldCheck className="h-[18px] w-[18px]" />
      </span>
      <span className="whitespace-nowrap font-headline-sm text-headline-sm tracking-tight text-white">
        Exam Arena
      </span>
    </div>
  );
}

/** One segment per question; `score` of them filled. */
function ScoreBar({ score, total }: { score: number; total: number }) {
  const safeTotal = Math.max(total, 1);
  const safeScore = Math.min(Math.max(score, 0), safeTotal);

  return (
    <div aria-hidden="true" className="flex w-full max-w-[280px] gap-1">
      {Array.from({ length: safeTotal }, (_, index) => (
        <span
          key={index}
          className={`h-2 flex-1 rounded-full ${index < safeScore ? "bg-primary-container" : "bg-white/10"}`}
        />
      ))}
    </div>
  );
}

export default async function SharedResultPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  // A malformed token returns null without touching the database; an unknown
  // token returns null after one query. Both render the styled not-found page.
  const result = await getSharedResult(token);
  if (!result) {
    notFound();
  }

  return (
    <>
      <MinimalHeader />
      <main id="main-content" tabIndex={-1} className="flex min-h-[calc(100vh-4rem)] w-full flex-col bg-surface pt-16">
        <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col items-center justify-center px-space-md py-space-xl">
          <div className="mb-space-lg flex max-w-full items-center gap-space-xs rounded-full bg-surface-container-high px-space-md py-1.5 shadow-sm">
            <IconShieldCheck className="h-[18px] w-[18px] shrink-0 text-primary" />
            <span className="font-label-md text-label-md uppercase tracking-wider text-on-surface-variant">
              Public Assessment Certificate
            </span>
          </div>

          <div className="relative w-full max-w-[580px]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-1.5 -z-10 rounded-[20px] bg-gradient-to-tr from-primary to-tertiary-container opacity-25 blur-xl"
            />
            <div className="relative w-full overflow-hidden rounded-2xl bg-navy p-space-lg text-white shadow-[0_20px_50px_-10px_rgba(17,24,43,0.35)] sm:p-space-xl">
              <div className="mb-space-lg flex items-center justify-between gap-space-sm pb-space-lg">
                <div className="min-w-0">
                  <CardLogo />
                </div>
                <div className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/5 px-space-sm py-1">
                  <IconShieldCheck className="h-4 w-4 shrink-0 text-success" />
                  <span className="whitespace-nowrap font-label-md text-label-md uppercase tracking-wider text-success sm:font-label-sm sm:text-label-sm">
                    Verified server score
                  </span>
                </div>
              </div>

              <div className="flex flex-col items-center text-center">
                <span className="mb-space-xs font-label-md text-label-md uppercase tracking-wider text-secondary-fixed-dim">
                  Official Assessment
                </span>
                <h1 className="mb-space-md font-headline-md text-headline-md font-bold tracking-tight text-white">
                  {result.quizTitle}
                </h1>

                <div className="mb-space-xl flex max-w-full flex-wrap items-center justify-center gap-x-space-xs gap-y-1 rounded-full bg-white/5 px-space-md py-1">
                  <span className="font-body-md text-body-md text-outline-variant sm:font-body-sm sm:text-body-sm">Candidate:</span>
                  <span className="min-w-0 break-words font-label-lg text-label-lg font-semibold text-white">
                    {result.displayName}
                  </span>
                </div>

                <div className="my-space-md flex flex-col items-center justify-center">
                  <div className="font-display-lg text-[56px] leading-[60px] font-bold tracking-tight tabular-nums text-white sm:text-[72px] sm:leading-[76px]">
                    {result.score}
                    {result.total !== null ? (
                      <>
                        <span className="text-[36px] font-normal text-outline-variant sm:text-[48px]">/</span>
                        {result.total}
                      </>
                    ) : null}
                  </div>
                  <span className="mt-space-xs text-center font-label-md text-label-md uppercase tracking-widest text-outline-variant sm:font-label-sm sm:text-label-sm">
                    Server-Calculated Score
                  </span>
                  {result.total === null ? (
                    <span className="mt-space-xs text-center font-body-md text-body-md text-outline-variant sm:font-body-sm sm:text-body-sm">
                      Question total not recorded
                    </span>
                  ) : null}
                </div>

                {result.total !== null && result.total > 0 ? (
                  <div className="my-space-md w-full max-w-[280px]">
                    <ScoreBar score={result.score} total={result.total} />
                  </div>
                ) : null}

                <div className="mt-space-md flex max-w-full flex-wrap items-center justify-center gap-x-space-xs gap-y-1 text-outline-variant">
                  <IconCalendar className="h-4 w-4 shrink-0" />
                  <span className="font-body-md text-body-md text-outline-variant sm:font-body-sm sm:text-body-sm">
                    Completed on {dateFormatter.format(result.completedAt)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-space-lg flex w-full max-w-[580px] flex-col items-stretch gap-space-md">
            <ShareLinkControl path={`/r/${token}`} />
            <ButtonLink href="/" variant="secondary" className="w-full sm:w-auto">
              <span className="whitespace-nowrap">Explore Exam Arena</span>
              <IconArrowRight className="h-[18px] w-[18px] shrink-0" />
            </ButtonLink>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}

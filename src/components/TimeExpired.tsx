import Badge from "@/components/Badge";
import { ButtonLink } from "@/components/Button";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import { IconArrowLeft, IconClock, IconShieldCheck } from "@/components/icons";
import { REFUSAL_SENTENCES } from "@/server/refusals";

/**
 * Screen 08 (design/08-time-expired): the attempt passed its deadline without
 * an accepted submission, so the server refuses a new one (SPEC D5, D6).
 * Reuses the existing Badge (expired = danger style), Button, Header and Footer.
 */
export default function TimeExpired({
  quizTitle,
  displayName,
}: {
  quizTitle: string;
  displayName: string;
}) {
  return (
    <>
      <Header user={{ displayName }} />
      <main id="main-content" tabIndex={-1} className="w-full pt-16 bg-surface min-h-[calc(100vh-4rem)]">
        <div className="mx-auto flex w-full max-w-[1440px] flex-col items-center px-space-md py-space-xl sm:px-margin">
          <div className="relative w-full max-w-[620px] mx-auto py-space-xl flex flex-col items-center">
            <div
              aria-hidden="true"
              className="absolute -top-12 -left-16 h-80 w-80 rounded-full bg-primary/5 blur-3xl pointer-events-none"
            />
            <div
              aria-hidden="true"
              className="absolute -bottom-12 -right-12 h-72 w-72 rounded-full bg-danger/5 blur-3xl pointer-events-none"
            />

            <div className="relative w-full bg-surface-container-lowest rounded-xl shadow-xl shadow-surface-dim/40 p-space-lg sm:p-space-xl flex flex-col items-center text-center">
              <div className="w-20 h-20 rounded-full bg-danger/10 flex items-center justify-center mb-space-lg">
                <div className="w-14 h-14 rounded-full bg-danger/15 flex items-center justify-center">
                  <IconClock className="h-8 w-8 text-danger" />
                </div>
              </div>

              <div className="mb-space-md inline-flex items-center justify-center gap-space-sm rounded-full bg-danger/10 px-space-md py-1 text-danger-strong">
                <Badge status="expired" />
                <span className="font-label-md text-label-md font-semibold uppercase tracking-wider whitespace-nowrap">
                  Deadline passed
                </span>
              </div>

              <div className="mb-space-xs font-label-md text-label-md uppercase tracking-widest font-semibold text-on-surface-variant">
                {quizTitle}
              </div>

              <h1 className="mb-space-sm font-headline-lg-mobile text-headline-lg-mobile font-bold tracking-tight sm:font-headline-lg sm:text-headline-lg text-on-surface">
                {REFUSAL_SENTENCES.timeUpHeadline}
              </h1>

              <p className="max-w-[460px] mb-space-lg font-body-lg text-body-lg leading-relaxed sm:font-body-md sm:text-body-md text-on-surface-variant">
                {REFUSAL_SENTENCES.timeUpDetail}
              </p>

              <div className="mb-space-xl flex w-full items-center justify-center gap-space-xs rounded-lg bg-surface-container-low px-space-md py-2.5 text-on-surface-variant">
                <IconShieldCheck className="h-[18px] w-[18px] shrink-0 text-outline" />
                <span className="font-body-md text-body-md sm:font-body-sm sm:text-body-sm">
                  Submissions after the deadline are refused by the server.
                </span>
              </div>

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

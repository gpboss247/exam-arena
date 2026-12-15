import { ButtonLink } from "@/components/Button";
import { IconArrowLeft, IconArrowRight, IconInfo, IconLock } from "@/components/icons";

/**
 * The protected-page gate, matching design/10-sign-in-required.
 * `nextPath` is the intended return path; it is encoded into the sign-in link,
 * and the sign-in Server Action validates it again independently.
 */
export default function SignInRequired({ nextPath = "/results" }: { nextPath?: string }) {
  const signInHref = `/sign-in?next=${encodeURIComponent(nextPath)}`;

  return (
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
          Sign in to start your challenge.
        </h1>

        <p className="font-body-md text-body-md text-on-surface-variant max-w-md mb-space-xl">
          Sign in to begin your quiz and keep your attempt linked to your student account.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-space-md w-full sm:w-auto mb-space-xl">
          <ButtonLink href="/#quizzes" variant="secondary" className="w-full sm:w-auto">
            <IconArrowLeft className="h-[18px] w-[18px]" />
            Back to Quizzes
          </ButtonLink>
          <ButtonLink href={signInHref} variant="primary" className="w-full sm:w-auto">
            Continue to Sign In
            <IconArrowRight className="h-[18px] w-[18px]" />
          </ButtonLink>
        </div>

        <div className="w-full pt-space-md flex items-center justify-center gap-space-xs">
          <IconInfo className="h-4 w-4 shrink-0 text-secondary" />
          <p className="font-body-md text-body-md text-secondary sm:font-body-sm sm:text-body-sm">
            Shared result cards can be viewed without signing in.
          </p>
        </div>
      </div>
    </div>
  );
}

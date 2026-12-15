export default function Footer() {
  return (
    <footer className="mt-space-xl w-full bg-surface-container-low">
      <div className="mx-auto flex max-w-[1440px] flex-col items-center justify-between gap-space-md px-space-md py-space-lg sm:flex-row sm:px-margin">
        <div className="flex flex-col items-center gap-space-xs sm:items-start">
          <p className="font-label-lg text-label-lg text-on-surface">
            Challenge yourself. Prove your knowledge.
          </p>
          <p className="font-label-md text-label-md text-on-surface-variant sm:font-label-sm sm:text-label-sm">
            © 2026 Exam Arena. All rights reserved.
          </p>
        </div>
        <p className="text-center font-body-md text-body-md text-on-surface-variant sm:font-body-sm sm:text-body-sm sm:text-right">
          Focused practice. Fair assessment. Results worth sharing.
        </p>
      </div>
    </footer>
  );
}

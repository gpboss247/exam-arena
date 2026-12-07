import Link from "next/link";

const shieldPath =
  "M12 2.75 4.75 5.5v5.75c0 4.6 3.09 8.88 7.25 10 4.16-1.12 7.25-5.4 7.25-10V5.5L12 2.75Z";

/**
 * The one Exam Arena mark: a royal indigo shield joined to the "Exam Arena"
 * wordmark on a single line. Used in every header, at every breakpoint.
 */
export default function Logo() {
  return (
    <Link
      href="/"
      className="flex shrink-0 items-center gap-space-sm rounded-sm whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-container"
      aria-label="Exam Arena home"
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="h-9 w-auto shrink-0"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path d={shieldPath} fill="#6258E8" />
        <path
          d="m8.9 11.7 2.1 2.1 4.2-4.4"
          fill="none"
          stroke="#ffffff"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="whitespace-nowrap font-sora text-title-md leading-none font-semibold tracking-tight text-on-surface">
        Exam Arena
      </span>
    </Link>
  );
}

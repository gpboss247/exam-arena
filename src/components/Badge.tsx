export type BadgeStatus = "available" | "completed" | "closed" | "in-progress" | "expired";

/*
 * Pill-shaped status badges. Four tint mappings:
 * Available = Electric Blue (tertiary), Completed = Mint (success),
 * Closed = neutral grey, In progress = Royal Indigo (primary).
 * Amber (warning) is reserved for time-related indicators only, so it is never
 * used here; Soft Red is reserved for rejections.
 */
const statusStyles: Record<
  BadgeStatus,
  { label: string; className: string; dotClassName: string }
> = {
  available: {
    label: "Available",
    className: "bg-tertiary-fixed text-on-tertiary-fixed-variant",
    dotClassName: "bg-tertiary-container",
  },
  completed: {
    label: "Completed",
    className: "bg-success/10 text-success-strong",
    dotClassName: "bg-success",
  },
  closed: {
    label: "Closed",
    className: "bg-surface-container-high text-slate-strong",
    dotClassName: "bg-secondary-fixed-dim",
  },
  "in-progress": {
    label: "In progress",
    className: "bg-primary-container/10 text-primary",
    dotClassName: "bg-primary-container",
  },
  expired: {
    label: "Time expired",
    className: "bg-danger/10 text-danger-strong",
    dotClassName: "bg-danger",
  },
};

export default function Badge({
  status,
  className,
}: {
  status: BadgeStatus;
  className?: string;
}) {
  const style = statusStyles[status];

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 font-label-md text-label-md whitespace-nowrap sm:font-label-sm sm:text-label-sm ${style.className}${className ? ` ${className}` : ""}`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${style.dotClassName}`}
      />
      {style.label}
    </span>
  );
}

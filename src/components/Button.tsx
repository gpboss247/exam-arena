import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonVariant = "primary" | "secondary";

/*
 * DESIGN.md buttons: primary = Royal Indigo fill with a white label, secondary =
 * white fill with a 1px deep-navy (20%) border and dark charcoal text, 10px radius.
 */
const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-primary-container text-on-primary shadow-sm hover:bg-primary hover:shadow-md",
  secondary:
    "bg-surface-container-lowest text-charcoal border-[1.5px] border-deep-navy/20 hover:border-primary-container hover:text-primary-container",
};

const baseClasses =
  "inline-flex min-h-11 items-center justify-center gap-space-sm rounded-[10px] px-space-lg font-label-lg text-label-lg whitespace-nowrap transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-container sm:py-3";

function classNames(...values: Array<string | false | undefined>) {
  return values.filter(Boolean).join(" ");
}

type ButtonProps = {
  children: ReactNode;
  variant?: ButtonVariant;
  className?: string;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children">;

/** A real <button> for actions. */
export function Button({
  children,
  variant = "primary",
  className,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={classNames(baseClasses, variantClasses[variant], className)}
      {...props}
    >
      {children}
    </button>
  );
}

type ButtonLinkProps = {
  children: ReactNode;
  href: string;
  variant?: ButtonVariant;
  className?: string;
};

/** The same visual button, rendered as a next/link navigation. */
export function ButtonLink({
  children,
  href,
  variant = "primary",
  className,
}: ButtonLinkProps) {
  return (
    <Link
      href={href}
      className={classNames(baseClasses, variantClasses[variant], className)}
    >
      {children}
    </Link>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import Logo from "@/components/Logo";
import { IconClose, IconMenu } from "@/components/icons";
import { signOut } from "@/server/auth/actions";
import { buildInitials } from "@/server/auth/validation";

export type HeaderUser = { displayName: string } | null;

const navLinks = [
  { href: "/", label: "Home" },
  { href: "/#quizzes", label: "Explore Quizzes" },
  { href: "/results", label: "My Results" },
];

/**
 * Active nav link follows the current route, not the mockup.
 * Home is active only on "/"; Explore Quizzes only when the path starts with
 * "/quizzes"; My Results only when the path starts with "/results".
 */
const activeRules: Record<string, (pathname: string) => boolean> = {
  "/": (pathname) => pathname === "/",
  "/#quizzes": (pathname) =>
    pathname === "/quizzes" || pathname.startsWith("/quizzes/"),
  "/results": (pathname) =>
    pathname === "/results" || pathname.startsWith("/results/"),
};

function isActivePath(pathname: string, href: string) {
  const rule = activeRules[href];
  return rule ? rule(pathname) : false;
}

function navLinkClass(active: boolean) {
  return `rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-container ${
    active
      ? "border-b-2 border-primary-container py-1 font-label-lg text-label-lg font-medium text-primary-container transition-colors"
      : "border-b-2 border-transparent py-1 font-label-lg text-label-lg text-on-surface-variant transition-colors hover:text-on-surface"
  }`;
}

export default function Header({ user }: { user: HeaderUser }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-outline-variant/40 bg-surface-container-lowest/95 backdrop-blur-md">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface-container-lowest focus:px-space-md focus:py-space-sm focus:font-label-lg focus:text-label-lg focus:text-on-surface focus:outline-2 focus:outline-offset-2 focus:outline-primary-container"
      >
        Skip to main content
      </a>
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-gutter px-space-md sm:px-margin">
        <div className="flex items-center gap-space-xl">
          <Logo />

          <nav
            aria-label="Main navigation"
            className="hidden items-center gap-space-lg md:flex"
          >
            {navLinks.map((link) => {
              const active = isActivePath(pathname, link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={navLinkClass(active)}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-space-sm">
          {user ? (
            <>
              <div className="hidden flex-col items-end sm:flex">
                <span className="font-label-lg text-label-lg text-on-surface">
                  {user.displayName}
                </span>
                <form action={signOut}>
                  <button
                    type="submit"
                    className="rounded-sm font-label-lg text-label-lg text-on-surface-variant transition-colors hover:text-primary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-container"
                  >
                    Sign out
                  </button>
                </form>
              </div>
              <div
                aria-hidden="true"
                title={user.displayName}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-container font-label-md text-label-md text-on-primary"
              >
                {buildInitials(user.displayName)}
              </div>
            </>
          ) : (
            <Link
              href="/sign-in"
              className="inline-flex items-center justify-center rounded-[10px] bg-primary-container px-space-md min-h-11 sm:min-h-0 sm:py-2 font-label-lg text-label-lg text-on-primary transition-colors hover:bg-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-container"
            >
              Sign in
            </Link>
          )}

          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="compact-menu"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            className="flex h-11 w-11 items-center justify-center rounded-md text-on-surface transition-colors hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-container md:hidden"
          >
            {menuOpen ? (
              <IconClose className="h-5 w-5" />
            ) : (
              <IconMenu className="h-5 w-5" />
            )}
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav
          id="compact-menu"
          aria-label="Mobile navigation"
          className="border-t border-outline-variant/40 bg-surface-container-lowest px-space-md py-space-sm md:hidden"
        >
          <ul className="flex flex-col">
            {navLinks.map((link) => {
              const active = isActivePath(pathname, link.href);
              return (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setMenuOpen(false)}
                    className={`block rounded-md px-space-sm py-space-sm font-label-lg text-label-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-container ${
                      active
                        ? "bg-primary-fixed text-primary-container"
                        : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
                    }`}
                  >
                    {link.label}
                  </Link>
                </li>
              );
            })}
          </ul>
          {user ? (
            <form action={signOut} className="mt-space-sm border-t border-outline-variant/40 pt-space-sm">
              <button
                type="submit"
                className="flex w-full items-center rounded-md px-space-sm py-space-sm text-left font-label-lg text-label-lg text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-container"
              >
                Sign out
              </button>
            </form>
          ) : (
            <div className="mt-space-sm border-t border-outline-variant/40 pt-space-sm">
              <Link
                href="/sign-in"
                onClick={() => setMenuOpen(false)}
                className="flex w-full items-center rounded-md px-space-sm py-space-sm font-label-lg text-label-lg text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-container"
              >
                Sign in
              </Link>
            </div>
          )}
        </nav>
      )}
    </header>
  );
}

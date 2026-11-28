"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import Logo from "@/components/Logo";
import { IconClose, IconMenu } from "@/components/icons";

// Placeholder profile until authentication exists (SPEC.md D9: "Onaimor G.").
const currentUser = { displayName: "Onaimor G.", initials: "OG", role: "Candidate" };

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
  return active
    ? "border-b-2 border-primary-container py-1 font-label-lg text-label-lg font-medium text-primary-container transition-colors"
    : "border-b-2 border-transparent py-1 font-label-lg text-label-lg text-on-surface-variant transition-colors hover:text-on-surface";
}

export default function Header() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-outline-variant/40 bg-surface-container-lowest/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-gutter px-space-md sm:px-margin">
        <div className="flex items-center gap-space-xl">
          <Logo />

          <nav
            aria-label="Main"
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
          <div className="hidden flex-col items-end sm:flex">
            <span className="font-label-lg text-label-lg text-on-surface">
              {currentUser.displayName}
            </span>
            <span className="flex items-center gap-space-xs font-label-md text-label-md text-on-surface-variant">
              <span
                aria-hidden="true"
                className="inline-block h-2 w-2 rounded-full bg-primary-container"
              />
              {currentUser.role}
            </span>
          </div>
          <div
            aria-hidden="true"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-container font-label-md text-label-md text-on-primary"
          >
            {currentUser.initials}
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="compact-menu"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            className="flex h-10 w-10 items-center justify-center rounded-md text-on-surface transition-colors hover:bg-surface-container md:hidden"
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
          aria-label="Compact"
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
                    className={`block rounded-md px-space-sm py-space-sm font-label-lg text-label-lg ${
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
        </nav>
      )}
    </header>
  );
}

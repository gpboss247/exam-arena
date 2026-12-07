import Logo from "@/components/Logo";

/** Minimal header: the shield logo only. Used where navigation is a distraction. */
export default function MinimalHeader() {
  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-outline-variant/40 bg-surface-container-lowest/95 backdrop-blur-md">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface-container-lowest focus:px-space-md focus:py-space-sm focus:font-label-lg focus:text-label-lg focus:text-on-surface focus:outline-2 focus:outline-offset-2 focus:outline-primary-container"
      >
        Skip to main content
      </a>
      <div className="mx-auto flex h-16 max-w-[1440px] items-center px-space-md sm:px-margin">
        <Logo />
      </div>
    </header>
  );
}

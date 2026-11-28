import Logo from "@/components/Logo";

/** Minimal header: the shield logo only. Used where navigation is a distraction. */
export default function MinimalHeader() {
  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-outline-variant/40 bg-surface-container-lowest/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center px-space-md sm:px-margin">
        <Logo />
      </div>
    </header>
  );
}

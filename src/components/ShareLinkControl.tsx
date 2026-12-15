"use client";

import { useId, useRef, useState, useSyncExternalStore } from "react";

import { Button } from "@/components/Button";
import { IconCopy, IconLink } from "@/components/icons";

/**
 * Copy-link control for the public share card: the read-only URL field and the
 * "Copy Share Link" button.
 *
 * The full URL is built in the browser from `window.location.origin`: no
 * environment variable, no request header and nothing hardcoded. The origin is
 * read through `useSyncExternalStore` with an empty server snapshot, so the
 * server HTML and the first client render agree (the path alone) and the full
 * URL appears only after hydration. Nothing can change the origin, so
 * `subscribeToOrigin` only returns an unsubscribe function.
 */

function subscribeToOrigin(): () => void {
  return () => {};
}

function readOrigin(): string {
  return window.location.origin;
}

function readServerOrigin(): string {
  return "";
}

type CopyStatus = "idle" | "copied" | "manual";

export default function ShareLinkControl({ path }: { path: string }) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [status, setStatus] = useState<CopyStatus>("idle");
  const inputId = useId();

  const origin = useSyncExternalStore(subscribeToOrigin, readOrigin, readServerOrigin);
  const shareUrl = origin.length > 0 ? `${origin}${path}` : path;

  const selectInput = () => {
    const input = inputRef.current;
    if (input !== null) {
      input.focus();
      input.select();
    }
  };

  const copyShareLink = () => {
    // Read the origin here, in the event handler, never during rendering.
    const currentOrigin = window.location.origin;
    const url = currentOrigin.length > 0 ? `${currentOrigin}${path}` : path;
    const clipboard: Clipboard | undefined = navigator.clipboard;

    if (clipboard === undefined || typeof clipboard.writeText !== "function") {
      // No clipboard access: select the text so Ctrl+C works.
      selectInput();
      setStatus("manual");
      return;
    }

    clipboard.writeText(url).then(
      () => {
        setStatus("copied");
      },
      () => {
        // Denied or unavailable: the same manual fallback.
        selectInput();
        setStatus("manual");
      },
    );
  };

  return (
    <div className="flex w-full flex-col gap-space-sm">
      <div className="flex flex-col items-center gap-space-xs rounded-xl bg-surface-container-lowest p-space-sm shadow-sm sm:flex-row">
        <div className="flex w-full min-w-0 items-center gap-space-sm px-space-md">
          <IconLink className="h-[18px] w-[18px] shrink-0 text-outline" />
          <label htmlFor={inputId} className="sr-only">
            Share link
          </label>
          <input
            ref={inputRef}
            id={inputId}
            type="text"
            readOnly
            value={shareUrl}
            onFocus={selectInput}
            className="min-h-11 w-full min-w-0 truncate rounded-sm bg-transparent font-body-lg text-body-lg text-on-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-container sm:min-h-0 sm:font-body-sm sm:text-body-sm"
          />
        </div>
        <Button variant="primary" className="w-full shrink-0 sm:w-auto" onClick={copyShareLink}>
          <IconCopy className="h-[18px] w-[18px] shrink-0" />
          <span className="whitespace-nowrap">Copy Share Link</span>
        </Button>
      </div>

      <p aria-live="polite" className="min-h-4 font-label-md text-label-md text-on-surface-variant">
        {status === "copied" ? "Link copied" : null}
        {status === "manual" ? "Press Ctrl+C to copy" : null}
      </p>
    </div>
  );
}

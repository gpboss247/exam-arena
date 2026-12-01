"use client";

import { useFormStatus } from "react-dom";

import { Button } from "@/components/Button";
import { IconArrowRight } from "@/components/icons";

/**
 * Submit button for the "Start Quiz" form on the quiz overview.
 *
 * It must be a child of the <form>, because useFormStatus reads the nearest
 * enclosing form. The attempt itself is created by the `startQuiz` Server
 * Action when the student presses the button (a POST), never by a GET.
 */
export function StartQuizSubmit() {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" variant="primary" className="w-full" disabled={pending}>
      <span aria-live="polite" className="whitespace-nowrap">
        {pending ? "Starting…" : "Start Quiz"}
      </span>
      <IconArrowRight className="h-5 w-5 shrink-0" />
    </Button>
  );
}

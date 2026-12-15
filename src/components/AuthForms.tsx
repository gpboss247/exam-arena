"use client";

import Link from "next/link";
import { useActionState } from "react";

import { Button } from "@/components/Button";
import { signIn, signUp, type AuthActionState } from "@/server/auth/actions";

export const initialAuthState: AuthActionState = {};

const inputClasses =
  "min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-space-md py-2.5 font-body-lg text-body-lg text-on-surface transition-colors focus:border-primary-container focus-visible:border-primary-container focus-visible:ring-2 focus-visible:ring-primary-container focus-visible:ring-offset-1 focus-visible:ring-offset-surface-container-lowest sm:font-body-md sm:text-body-md";

const labelClasses = "block font-label-lg text-label-lg text-on-surface mb-space-xs";

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) {
    return null;
  }
  return (
    <p id={id} role="alert" className="mt-1.5 font-body-md text-body-md text-danger-strong sm:font-body-sm sm:text-body-sm">
      {message}
    </p>
  );
}

function FormError({ message }: { message?: string }) {
  if (!message) {
    return null;
  }
  return (
    <div
      role="alert"
      className="mb-space-lg rounded-lg border border-danger/30 bg-danger/5 px-space-md py-2.5 font-body-md text-body-md text-danger-strong sm:font-body-sm sm:text-body-sm"
    >
      {message}
    </div>
  );
}

export function SignInForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(signIn, initialAuthState);

  return (
    <form action={formAction} className="w-full text-left" noValidate>
      <input type="hidden" name="next" value={next} />

      <FormError message={state.error} />

      <div className="mb-space-lg">
        <label htmlFor="email" className={labelClasses}>
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state.values?.email ?? ""}
          aria-invalid={state.fieldErrors?.email ? true : undefined}
          aria-describedby={state.fieldErrors?.email ? "email-error" : undefined}
          className={inputClasses}
        />
        <FieldError id="email-error" message={state.fieldErrors?.email} />
      </div>

      <div className="mb-space-xl">
        <label htmlFor="password" className={labelClasses}>
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          aria-invalid={state.fieldErrors?.password ? true : undefined}
          aria-describedby={state.fieldErrors?.password ? "password-error" : undefined}
          className={inputClasses}
        />
        <FieldError id="password-error" message={state.fieldErrors?.password} />
      </div>

      <Button type="submit" variant="primary" className="w-full" disabled={pending}>
        {pending ? "Signing in…" : "Sign In"}
      </Button>

      <p className="mt-space-lg text-center font-body-md text-body-md text-on-surface-variant sm:font-body-sm sm:text-body-sm">
        Don&apos;t have an account?{" "}
        <Link
          href={`/sign-up?next=${encodeURIComponent(next)}`}
          className="font-label-lg text-label-lg text-primary-container rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-container"
        >
          Sign up
        </Link>
      </p>
    </form>
  );
}

export function SignUpForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(signUp, initialAuthState);

  return (
    <form action={formAction} className="w-full text-left" noValidate>
      <input type="hidden" name="next" value={next} />

      <FormError message={state.error} />

      <div className="mb-space-lg">
        <label htmlFor="fullName" className={labelClasses}>
          Full name
        </label>
        <input
          id="fullName"
          name="fullName"
          type="text"
          autoComplete="name"
          required
          defaultValue={state.values?.fullName ?? ""}
          aria-invalid={state.fieldErrors?.fullName ? true : undefined}
          aria-describedby={state.fieldErrors?.fullName ? "fullName-error" : undefined}
          className={inputClasses}
        />
        <FieldError id="fullName-error" message={state.fieldErrors?.fullName} />
      </div>

      <div className="mb-space-lg">
        <label htmlFor="email" className={labelClasses}>
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state.values?.email ?? ""}
          aria-invalid={state.fieldErrors?.email ? true : undefined}
          aria-describedby={state.fieldErrors?.email ? "email-error" : undefined}
          className={inputClasses}
        />
        <FieldError id="email-error" message={state.fieldErrors?.email} />
      </div>

      <div className="mb-space-xl">
        <label htmlFor="password" className={labelClasses}>
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          aria-invalid={state.fieldErrors?.password ? true : undefined}
          aria-describedby={
            state.fieldErrors?.password ? "password-hint password-error" : "password-hint"
          }
          className={inputClasses}
        />
        <p id="password-hint" className="mt-1.5 font-body-md text-body-md text-on-surface-variant sm:font-body-sm sm:text-body-sm">
          Use at least 8 characters.
        </p>
        <FieldError id="password-error" message={state.fieldErrors?.password} />
      </div>

      <Button type="submit" variant="primary" className="w-full" disabled={pending}>
        {pending ? "Creating account…" : "Create Account"}
      </Button>

      <p className="mt-space-lg text-center font-body-md text-body-md text-on-surface-variant sm:font-body-sm sm:text-body-sm">
        Already have an account?{" "}
        <Link
          href={`/sign-in?next=${encodeURIComponent(next)}`}
          className="font-label-lg text-label-lg text-primary-container rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-container"
        >
          Sign in
        </Link>
      </p>
    </form>
  );
}

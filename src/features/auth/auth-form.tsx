"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/field";
import type { AuthState } from "./actions";

type Mode = "login" | "signup";

export function AuthForm({
  action,
  mode,
}: {
  action: (prev: AuthState, formData: FormData) => Promise<AuthState>;
  mode: Mode;
}) {
  const [state, formAction, pending] = useActionState<AuthState, FormData>(action, undefined);
  const isSignup = mode === "signup";

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {isSignup ? (
        <>
          <Field label="Your name" htmlFor="name">
            <Input id="name" name="name" required autoComplete="name" />
          </Field>
          <Field label="Business name" htmlFor="organizationName">
            <Input id="organizationName" name="organizationName" required autoComplete="organization" />
          </Field>
        </>
      ) : null}

      <Field label="Email" htmlFor="email">
        <Input id="email" name="email" type="email" required autoComplete="email" />
      </Field>

      <Field
        label="Password"
        htmlFor="password"
        hint={isSignup ? "At least 10 characters." : undefined}
      >
        <Input
          id="password"
          name="password"
          type="password"
          required
          autoComplete={isSignup ? "new-password" : "current-password"}
        />
      </Field>

      <FormError message={state?.error} />

      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Please wait…" : isSignup ? "Create account" : "Sign in"}
      </Button>
    </form>
  );
}

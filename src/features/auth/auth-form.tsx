"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/field";
import type { AuthState } from "./actions";

type Mode = "login" | "signup";

export function AuthForm({
  action,
  mode,
  invite,
}: {
  action: (prev: AuthState, formData: FormData) => Promise<AuthState>;
  mode: Mode;
  /** Set when arriving from an invitation link: the email is fixed and no business name is asked. */
  invite?: { token: string; email: string };
}) {
  const [state, formAction, pending] = useActionState<AuthState, FormData>(action, undefined);
  const isSignup = mode === "signup";
  const [email, setEmail] = useState(invite?.email ?? "");

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {invite ? <input type="hidden" name="invite" value={invite.token} /> : null}

      {isSignup ? (
        <Field label="Your name" htmlFor="name">
          <Input id="name" name="name" required autoComplete="name" />
        </Field>
      ) : null}

      {isSignup && !invite ? (
        <Field label="Business name" htmlFor="organizationName">
          <Input id="organizationName" name="organizationName" required autoComplete="organization" />
        </Field>
      ) : null}

      <Field label="Email" htmlFor="email">
        {/* Controlled so the address survives a failed attempt, which resets uncontrolled forms. */}
        <Input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          readOnly={Boolean(invite)}
        />
      </Field>

      <Field label="Password" htmlFor="password" hint={isSignup ? "At least 10 characters." : undefined}>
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

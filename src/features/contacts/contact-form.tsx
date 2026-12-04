"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/field";
import type { ContactFormState } from "./actions";

type Defaults = Partial<Record<"firstName" | "lastName" | "email" | "phone" | "company" | "source", string | null>>;

export function ContactForm({
  action,
  defaults = {},
  submitLabel,
}: {
  action: (prev: ContactFormState, formData: FormData) => Promise<ContactFormState>;
  defaults?: Defaults;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState<ContactFormState, FormData>(action, undefined);
  const errors = state?.fieldErrors ?? {};

  return (
    <form action={formAction} className="grid gap-5 sm:grid-cols-2" noValidate>
      <Field label="First name" htmlFor="firstName">
        <Input
          id="firstName"
          name="firstName"
          required
          defaultValue={defaults.firstName ?? ""}
          aria-invalid={Boolean(errors.firstName)}
          autoComplete="given-name"
        />
        {errors.firstName ? <p className="text-xs text-danger">{errors.firstName}</p> : null}
      </Field>

      <Field label="Last name" htmlFor="lastName">
        <Input id="lastName" name="lastName" defaultValue={defaults.lastName ?? ""} autoComplete="family-name" />
        {errors.lastName ? <p className="text-xs text-danger">{errors.lastName}</p> : null}
      </Field>

      <Field label="Email" htmlFor="email">
        <Input
          id="email"
          name="email"
          type="email"
          defaultValue={defaults.email ?? ""}
          aria-invalid={Boolean(errors.email)}
          autoComplete="email"
        />
        {errors.email ? <p className="text-xs text-danger">{errors.email}</p> : null}
      </Field>

      <Field label="Phone" htmlFor="phone">
        <Input id="phone" name="phone" type="tel" defaultValue={defaults.phone ?? ""} autoComplete="tel" />
        {errors.phone ? <p className="text-xs text-danger">{errors.phone}</p> : null}
      </Field>

      <Field label="Company" htmlFor="company">
        <Input id="company" name="company" defaultValue={defaults.company ?? ""} autoComplete="organization" />
        {errors.company ? <p className="text-xs text-danger">{errors.company}</p> : null}
      </Field>

      <Field label="Source" htmlFor="source" hint="Where this contact came from, e.g. referral, website, event.">
        <Input id="source" name="source" defaultValue={defaults.source ?? ""} />
        {errors.source ? <p className="text-xs text-danger">{errors.source}</p> : null}
      </Field>

      <div className="sm:col-span-2 space-y-3">
        <FormError message={state?.error} />
        {state?.saved ? (
          <p role="status" className="text-sm text-success">
            Changes saved.
          </p>
        ) : null}
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}

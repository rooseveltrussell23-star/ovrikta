"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Select } from "@/components/ui/field";
import type { InviteState } from "./actions";

const ROLE_LABELS: Record<string, string> = { admin: "Admin", member: "Member" };

export function InviteForm({
  action,
  roles,
}: {
  action: (prev: InviteState, formData: FormData) => Promise<InviteState>;
  roles: string[];
}) {
  const [state, formAction, pending] = useActionState<InviteState, FormData>(action, undefined);
  const formRef = useRef<HTMLFormElement>(null);
  const [copied, setCopied] = useState(false);
  const errors = state?.fieldErrors ?? {};
  const link = state?.token && typeof window !== "undefined" ? `${window.location.origin}/invite/${state.token}` : null;

  useEffect(() => {
    if (state?.token) formRef.current?.reset();
  }, [state]);

  return (
    <div className="space-y-4">
      <form ref={formRef} action={formAction} className="grid gap-4 md:grid-cols-[1fr_12rem_auto] md:items-end" noValidate>
        <Field label="Email" htmlFor="invite-email">
          <Input id="invite-email" name="email" type="email" required aria-invalid={Boolean(errors.email)} />
          {errors.email ? <p className="text-xs text-danger">{errors.email}</p> : null}
        </Field>
        <Field label="Role" htmlFor="invite-role">
          <Select id="invite-role" name="role" defaultValue={roles[roles.length - 1]}>
            {roles.map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role] ?? role}
              </option>
            ))}
          </Select>
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? "Creating…" : "Create invite link"}
        </Button>
      </form>

      <FormError message={state?.error} />

      {link ? (
        <div className="rounded-xl border border-success/30 bg-success/10 p-4 text-sm">
          <p className="font-medium text-success">Invite created for {state?.email}.</p>
          <p className="mt-1 text-muted">
            Send this link to them yourself. It works once and expires in 7 days. You won’t be able to see it again.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <code className="min-w-0 flex-1 truncate rounded-lg bg-surface px-3 py-2 text-xs text-foreground">{link}</code>
            <Button
              type="button"
              variant="secondary"
              onClick={async () => {
                await navigator.clipboard.writeText(link);
                setCopied(true);
              }}
            >
              {copied ? "Copied" : "Copy link"}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

"use client";

import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Select } from "@/components/ui/field";
import type { ComposeState } from "./actions";

export function ComposeForm({
  action,
  hasPhone,
  hasEmail,
}: {
  action: (prev: ComposeState, formData: FormData) => Promise<ComposeState>;
  hasPhone: boolean;
  hasEmail: boolean;
}) {
  const [state, formAction, pending] = useActionState<ComposeState, FormData>(action, undefined);
  const formRef = useRef<HTMLFormElement>(null);
  const errors = state?.fieldErrors ?? {};

  useEffect(() => {
    if (state?.saved) formRef.current?.reset();
  }, [state]);

  const channels = [
    ...(hasEmail ? [{ value: "email", label: "Email" }] : []),
    ...(hasPhone ? [{ value: "sms", label: "SMS" }] : []),
  ];

  if (channels.length === 0) {
    return (
      <p className="text-sm text-muted">
        Add an email address or phone number to this contact to send messages.
      </p>
    );
  }

  return (
    <form ref={formRef} action={formAction} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <Field label="Channel" htmlFor="message-channel">
          <Select id="message-channel" name="channel" defaultValue={channels[0].value}>
            {channels.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
          {errors.channel ? <p className="text-xs text-danger">{errors.channel}</p> : null}
        </Field>
        <Field label="Subject" htmlFor="message-subject" hint="Required for email.">
          <Input id="message-subject" name="subject" aria-invalid={Boolean(errors.subject)} />
          {errors.subject ? <p className="text-xs text-danger">{errors.subject}</p> : null}
        </Field>
      </div>

      <Field label="Message" htmlFor="message-body">
        <textarea
          id="message-body"
          name="body"
          rows={4}
          required
          aria-invalid={Boolean(errors.body)}
          className="w-full resize-y rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-foreground outline-none transition placeholder:text-muted/70 focus:border-accent focus:ring-2 focus:ring-accent/30 aria-invalid:border-danger"
        />
        {errors.body ? <p className="text-xs text-danger">{errors.body}</p> : null}
      </Field>

      <FormError message={state?.error} />
      {state?.saved ? (
        <p role="status" className="text-sm text-success">
          Message sent.
        </p>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Sending…" : "Send message"}
      </Button>
    </form>
  );
}

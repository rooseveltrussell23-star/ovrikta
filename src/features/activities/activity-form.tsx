"use client";

import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Select } from "@/components/ui/field";
import { ACTIVITY_LABELS } from "@/features/tasks/schemas";
import type { ActivityFormState } from "@/features/tasks/actions";

export function ActivityForm({
  action,
}: {
  action: (prev: ActivityFormState, formData: FormData) => Promise<ActivityFormState>;
}) {
  const [state, formAction, pending] = useActionState<ActivityFormState, FormData>(action, undefined);
  const formRef = useRef<HTMLFormElement>(null);
  const errors = state?.fieldErrors ?? {};

  // Clear the note after a successful save so the next entry starts empty.
  useEffect(() => {
    if (state?.saved) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <Field label="Type" htmlFor="activity-type">
          <Select id="activity-type" name="type" defaultValue="note">
            {Object.entries(ACTIVITY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          {errors.type ? <p className="text-xs text-danger">{errors.type}</p> : null}
        </Field>
        <Field label="What happened?" htmlFor="activity-body">
          <textarea
            id="activity-body"
            name="body"
            rows={3}
            required
            aria-invalid={Boolean(errors.body)}
            placeholder="Summarise the call, paste the key points of the email, or add a note."
            className="w-full resize-y rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-foreground outline-none transition placeholder:text-muted/70 focus:border-accent focus:ring-2 focus:ring-accent/30 aria-invalid:border-danger"
          />
          {errors.body ? <p className="text-xs text-danger">{errors.body}</p> : null}
        </Field>
      </div>

      <FormError message={state?.error} />
      {state?.saved ? (
        <p role="status" className="text-sm text-success">
          Logged.
        </p>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Log activity"}
      </Button>
    </form>
  );
}

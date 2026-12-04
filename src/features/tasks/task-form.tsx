"use client";

import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Select } from "@/components/ui/field";
import type { TaskFormState } from "./actions";

export function TaskForm({
  action,
  contacts,
}: {
  action: (prev: TaskFormState, formData: FormData) => Promise<TaskFormState>;
  contacts: { id: string; firstName: string; lastName: string | null }[];
}) {
  const [state, formAction, pending] = useActionState<TaskFormState, FormData>(action, undefined);
  const formRef = useRef<HTMLFormElement>(null);
  const errors = state?.fieldErrors ?? {};

  useEffect(() => {
    if (state?.saved) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="grid gap-4 md:grid-cols-[1fr_11rem_14rem_auto] md:items-end" noValidate>
      <Field label="Task" htmlFor="task-title">
        <Input
          id="task-title"
          name="title"
          required
          placeholder="e.g. Send proposal to Acme"
          aria-invalid={Boolean(errors.title)}
        />
        {errors.title ? <p className="text-xs text-danger">{errors.title}</p> : null}
      </Field>

      <Field label="Due" htmlFor="task-due">
        <Input id="task-due" name="dueOn" type="date" aria-invalid={Boolean(errors.dueOn)} />
        {errors.dueOn ? <p className="text-xs text-danger">{errors.dueOn}</p> : null}
      </Field>

      <Field label="Contact" htmlFor="task-contact">
        <Select id="task-contact" name="contactId" defaultValue="">
          <option value="">None</option>
          {contacts.map((contact) => (
            <option key={contact.id} value={contact.id}>
              {contact.firstName} {contact.lastName ?? ""}
            </option>
          ))}
        </Select>
        {errors.contactId ? <p className="text-xs text-danger">{errors.contactId}</p> : null}
      </Field>

      <div className="space-y-2">
        <Button type="submit" disabled={pending} className="w-full md:w-auto">
          {pending ? "Adding…" : "Add task"}
        </Button>
      </div>

      <div className="md:col-span-4">
        <FormError message={state?.error} />
      </div>
    </form>
  );
}

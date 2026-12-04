"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Select } from "@/components/ui/field";
import type { DealFormState } from "./actions";

type Defaults = {
  title?: string;
  value?: string;
  stageId?: string;
  contactId?: string | null;
  expectedCloseOn?: string | null;
};

export function DealForm({
  action,
  stages,
  contacts,
  defaults = {},
  submitLabel,
}: {
  action: (prev: DealFormState, formData: FormData) => Promise<DealFormState>;
  /** Pass stages when creating a deal; omit on edit, where moving happens on the board. */
  stages?: { id: string; name: string }[];
  contacts: { id: string; firstName: string; lastName: string | null }[];
  defaults?: Defaults;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState<DealFormState, FormData>(action, undefined);
  const errors = state?.fieldErrors ?? {};

  return (
    <form action={formAction} className="grid gap-5 sm:grid-cols-2" noValidate>
      <div className="sm:col-span-2">
        <Field label="Deal title" htmlFor="title">
          <Input
            id="title"
            name="title"
            required
            defaultValue={defaults.title ?? ""}
            placeholder="e.g. Website redesign for Acme"
            aria-invalid={Boolean(errors.title)}
          />
          {errors.title ? <p className="text-xs text-danger">{errors.title}</p> : null}
        </Field>
      </div>

      <Field label="Value (USD)" htmlFor="value" hint="Whole dollars or cents, e.g. 2500 or 2500.50.">
        <Input
          id="value"
          name="value"
          inputMode="decimal"
          defaultValue={defaults.value ?? ""}
          placeholder="0"
          aria-invalid={Boolean(errors.value)}
        />
        {errors.value ? <p className="text-xs text-danger">{errors.value}</p> : null}
      </Field>

      <Field label="Expected close" htmlFor="expectedCloseOn">
        <Input
          id="expectedCloseOn"
          name="expectedCloseOn"
          type="date"
          defaultValue={defaults.expectedCloseOn ?? ""}
          aria-invalid={Boolean(errors.expectedCloseOn)}
        />
        {errors.expectedCloseOn ? <p className="text-xs text-danger">{errors.expectedCloseOn}</p> : null}
      </Field>

      {stages ? (
        <Field label="Stage" htmlFor="stageId">
          <Select id="stageId" name="stageId" defaultValue={defaults.stageId ?? stages[0]?.id}>
            {stages.map((stage) => (
              <option key={stage.id} value={stage.id}>
                {stage.name}
              </option>
            ))}
          </Select>
          {errors.stageId ? <p className="text-xs text-danger">{errors.stageId}</p> : null}
        </Field>
      ) : null}

      <Field label="Contact" htmlFor="contactId">
        <Select id="contactId" name="contactId" defaultValue={defaults.contactId ?? ""}>
          <option value="">No contact</option>
          {contacts.map((contact) => (
            <option key={contact.id} value={contact.id}>
              {contact.firstName} {contact.lastName ?? ""}
            </option>
          ))}
        </Select>
        {errors.contactId ? <p className="text-xs text-danger">{errors.contactId}</p> : null}
      </Field>

      <div className="space-y-3 sm:col-span-2">
        <FormError message={state?.error} />
        {state?.error === undefined && state !== undefined ? (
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

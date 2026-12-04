"use client";

import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/field";
import type { BusinessActionResult } from "./actions";

export function NewBusinessForm({
  action,
}: {
  action: (prev: BusinessActionResult, formData: FormData) => Promise<BusinessActionResult>;
}) {
  const [state, formAction, pending] = useActionState<BusinessActionResult, FormData>(action, undefined);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state === undefined && pending === false) formRef.current?.reset();
  }, [state, pending]);

  return (
    <form ref={formRef} action={formAction} className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end" noValidate>
      <Field label="Business name" htmlFor="new-business-name">
        <Input id="new-business-name" name="name" required placeholder="e.g. Second Location Ltd" />
      </Field>
      <Button type="submit" disabled={pending}>
        {pending ? "Creating…" : "Create business"}
      </Button>
      <div className="md:col-span-2">
        <FormError message={state?.error} />
      </div>
    </form>
  );
}

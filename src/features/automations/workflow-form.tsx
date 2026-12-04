"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Select } from "@/components/ui/field";
import { ACTION_LABELS, TRIGGER_LABELS } from "./schemas";
import type { WorkflowFormState } from "./actions";

export function WorkflowForm({
  action,
  stages,
}: {
  action: (prev: WorkflowFormState, formData: FormData) => Promise<WorkflowFormState>;
  stages: { id: string; name: string }[];
}) {
  const [state, formAction, pending] = useActionState<WorkflowFormState, FormData>(action, undefined);
  const [trigger, setTrigger] = useState("contact_created");
  const [actionType, setActionType] = useState("create_task");
  const formRef = useRef<HTMLFormElement>(null);
  const errors = state?.fieldErrors ?? {};

  useEffect(() => {
    if (state?.saved) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="grid gap-4 md:grid-cols-2" noValidate>
      <div className="md:col-span-2">
        <Field label="Name" htmlFor="wf-name">
          <Input id="wf-name" name="name" required placeholder="e.g. Follow up new leads" aria-invalid={Boolean(errors.name)} />
          {errors.name ? <p className="text-xs text-danger">{errors.name}</p> : null}
        </Field>
      </div>

      <Field label="When" htmlFor="wf-trigger">
        <Select id="wf-trigger" name="trigger" value={trigger} onChange={(e) => setTrigger(e.target.value)}>
          {Object.entries(TRIGGER_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Field>

      {trigger === "deal_stage_entered" ? (
        <Field label="Stage" htmlFor="wf-stage">
          <Select id="wf-stage" name="triggerStageId" defaultValue={stages[0]?.id}>
            {stages.map((stage) => (
              <option key={stage.id} value={stage.id}>
                {stage.name}
              </option>
            ))}
          </Select>
          {errors.triggerStageId ? <p className="text-xs text-danger">{errors.triggerStageId}</p> : null}
        </Field>
      ) : (
        <div aria-hidden className="hidden md:block" />
      )}

      <Field label="Do this" htmlFor="wf-action">
        <Select id="wf-action" name="action" value={actionType} onChange={(e) => setActionType(e.target.value)}>
          {Object.entries(ACTION_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Field>

      {actionType === "create_task" ? (
        <Field label="Due in (days)" htmlFor="wf-due" hint="Leave blank for no due date.">
          <Input id="wf-due" name="dueInDays" inputMode="numeric" placeholder="e.g. 2" aria-invalid={Boolean(errors.dueInDays)} />
          {errors.dueInDays ? <p className="text-xs text-danger">{errors.dueInDays}</p> : null}
        </Field>
      ) : (
        <div aria-hidden className="hidden md:block" />
      )}

      <div className="md:col-span-2">
        <Field label={actionType === "create_task" ? "Task title" : "Note text"} htmlFor="wf-text">
          <Input id="wf-text" name="actionText" required placeholder="e.g. Call to introduce yourself" aria-invalid={Boolean(errors.actionText)} />
          {errors.actionText ? <p className="text-xs text-danger">{errors.actionText}</p> : null}
        </Field>
      </div>

      <div className="space-y-3 md:col-span-2">
        <FormError message={state?.error} />
        {state?.saved ? (
          <p role="status" className="text-sm text-success">
            Automation saved and turned on.
          </p>
        ) : null}
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Create automation"}
        </Button>
      </div>
    </form>
  );
}

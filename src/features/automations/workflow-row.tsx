"use client";

import { useState, useTransition } from "react";
import { FormError } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import type { ActionResult } from "./actions";
import { ACTION_LABELS, TRIGGER_LABELS } from "./schemas";

export type WorkflowView = {
  id: string;
  name: string;
  enabled: boolean;
  trigger: string;
  triggerStageName: string | null;
  action: string;
  actionText: string;
  dueInDays: number | null;
};

export function WorkflowRow({
  workflow,
  onToggle,
  onDelete,
}: {
  workflow: WorkflowView;
  onToggle: (id: string, enabled: boolean) => Promise<ActionResult>;
  onDelete: (id: string) => Promise<ActionResult>;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function run(task: () => Promise<ActionResult>) {
    setError(undefined);
    startTransition(async () => {
      const result = await task();
      if (result?.error) setError(result.error);
    });
  }

  const trigger =
    workflow.trigger === "deal_stage_entered" && workflow.triggerStageName
      ? `A deal enters “${workflow.triggerStageName}”`
      : TRIGGER_LABELS[workflow.trigger] ?? workflow.trigger;

  return (
    <li className="py-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <p className="font-medium">{workflow.name}</p>
          <p className="mt-1 text-sm text-muted">
            {trigger} → {ACTION_LABELS[workflow.action] ?? workflow.action}: “{workflow.actionText}”
            {workflow.action === "create_task"
              ? workflow.dueInDays === null
                ? ""
                : ` due in ${workflow.dueInDays} day${workflow.dueInDays === 1 ? "" : "s"}`
              : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => onToggle(workflow.id, !workflow.enabled))}
            aria-pressed={workflow.enabled}
            className={cn(
              "h-8 rounded-lg border px-3 text-xs font-medium transition",
              workflow.enabled
                ? "border-success/30 bg-success/10 text-success"
                : "border-border text-muted hover:text-foreground",
            )}
          >
            {workflow.enabled ? "On" : "Off"}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (window.confirm(`Delete “${workflow.name}”? Its run history will be removed too.`)) {
                run(() => onDelete(workflow.id));
              }
            }}
            className="h-8 rounded-lg px-3 text-xs text-muted hover:bg-danger/10 hover:text-danger"
          >
            Delete
          </button>
        </div>
      </div>
      <div className="mt-2">
        <FormError message={error} />
      </div>
    </li>
  );
}

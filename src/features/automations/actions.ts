"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { hasRole } from "@/server/auth/permissions";
import { requireSession } from "@/server/auth/session";
import { NotFoundError } from "@/server/errors";
import {
  createWorkflow,
  deleteWorkflow,
  InvalidWorkflow,
  setWorkflowEnabled,
} from "@/server/services/workflows.service";
import { workflowSchema } from "./schemas";

export type WorkflowFormState =
  | {
      error?: string;
      saved?: boolean;
      fieldErrors?: Partial<Record<"name" | "trigger" | "triggerStageId" | "action" | "actionText" | "dueInDays", string>>;
    }
  | undefined;

export type ActionResult = { error?: string } | undefined;

function fields(formData: FormData): Record<string, string> {
  return Object.fromEntries(
    Array.from(formData.entries()).map(([key, value]) => [key, typeof value === "string" ? value : ""]),
  );
}

function fail(err: unknown): ActionResult {
  if (err instanceof NotFoundError || err instanceof InvalidWorkflow) return { error: err.message };
  throw err;
}

export async function createWorkflowAction(_prev: WorkflowFormState, formData: FormData): Promise<WorkflowFormState> {
  const ctx = await requireSession();
  if (!hasRole(ctx, "admin")) return { error: "Only admins can manage automations." };
  const parsed = workflowSchema.safeParse(fields(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { error: "Please fix the highlighted fields.", fieldErrors };
  }

  const data = parsed.data;
  const stageId = data.triggerStageId ?? "";
  if (data.trigger === "deal_stage_entered" && !z.uuid().safeParse(stageId).success) {
    return { error: "Please fix the highlighted fields.", fieldErrors: { triggerStageId: "Choose a stage" } };
  }

  try {
    await createWorkflow(
      { organizationId: ctx.organizationId, userId: ctx.userId },
      {
        name: data.name,
        trigger: data.trigger,
        triggerStageId: stageId || null,
        action: data.action,
        actionText: data.actionText,
        dueInDays: data.dueInDays === "" ? null : Number(data.dueInDays),
      },
    );
  } catch (err) {
    return fail(err) ?? undefined;
  }
  revalidatePath("/automations");
  return { saved: true };
}

export async function setWorkflowEnabledAction(id: string, enabled: boolean): Promise<ActionResult> {
  const ctx = await requireSession();
  if (!hasRole(ctx, "admin")) return { error: "Only admins can manage automations." };
  if (!z.uuid().safeParse(id).success) return { error: "Automation not found" };
  try {
    await setWorkflowEnabled({ organizationId: ctx.organizationId, userId: ctx.userId }, id, enabled);
  } catch (err) {
    return fail(err);
  }
  revalidatePath("/automations");
  return undefined;
}

export async function deleteWorkflowAction(id: string): Promise<ActionResult> {
  const ctx = await requireSession();
  if (!hasRole(ctx, "admin")) return { error: "Only admins can manage automations." };
  if (!z.uuid().safeParse(id).success) return { error: "Automation not found" };
  try {
    await deleteWorkflow({ organizationId: ctx.organizationId, userId: ctx.userId }, id);
  } catch (err) {
    return fail(err);
  }
  revalidatePath("/automations");
  return undefined;
}

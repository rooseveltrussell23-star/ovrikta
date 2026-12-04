"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { NotFoundError } from "@/server/errors";
import { createTask, deleteTask, setTaskCompleted } from "@/server/services/tasks.service";
import { logActivity, type ActivityEntity } from "@/server/services/activities.service";
import { activitySchema, taskSchema, toTaskInput } from "./schemas";

export type TaskFormState =
  | {
      error?: string;
      saved?: boolean;
      fieldErrors?: Partial<Record<"title" | "dueOn" | "contactId" | "dealId", string>>;
    }
  | undefined;

export type ActionResult = { error?: string } | undefined;

function fields(formData: FormData): Record<string, string> {
  return Object.fromEntries(
    Array.from(formData.entries()).map(([key, value]) => [key, typeof value === "string" ? value : ""]),
  );
}

function fail(err: unknown): ActionResult {
  if (err instanceof NotFoundError) return { error: err.message };
  throw err;
}

function revalidateAll(...paths: string[]) {
  revalidatePath("/tasks");
  revalidatePath("/dashboard");
  for (const path of paths) revalidatePath(path);
}

export async function createTaskAction(_prev: TaskFormState, formData: FormData): Promise<TaskFormState> {
  const ctx = await requireSession();
  const parsed = taskSchema.safeParse(fields(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { error: "Please fix the highlighted fields.", fieldErrors };
  }

  try {
    await createTask({ organizationId: ctx.organizationId, userId: ctx.userId }, toTaskInput(parsed.data));
  } catch (err) {
    return fail(err);
  }
  revalidateAll();
  return { saved: true };
}

export async function setTaskCompletedAction(id: string, completed: boolean): Promise<ActionResult> {
  const ctx = await requireSession();
  if (!z.uuid().safeParse(id).success) return { error: "Task not found" };
  try {
    await setTaskCompleted({ organizationId: ctx.organizationId, userId: ctx.userId }, id, completed);
  } catch (err) {
    return fail(err);
  }
  revalidateAll();
  return undefined;
}

export async function deleteTaskAction(id: string): Promise<ActionResult> {
  const ctx = await requireSession();
  if (!z.uuid().safeParse(id).success) return { error: "Task not found" };
  try {
    await deleteTask({ organizationId: ctx.organizationId, userId: ctx.userId }, id);
  } catch (err) {
    return fail(err);
  }
  revalidateAll();
  return undefined;
}

export type ActivityFormState =
  | { error?: string; saved?: boolean; fieldErrors?: Partial<Record<"type" | "body", string>> }
  | undefined;

/** Logs a note, call, email, or meeting against a contact or deal. */
export async function logActivityAction(
  entity: ActivityEntity,
  _prev: ActivityFormState,
  formData: FormData,
): Promise<ActivityFormState> {
  const ctx = await requireSession();
  const parsed = activitySchema.safeParse(fields(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { error: "Please fix the highlighted fields.", fieldErrors };
  }

  try {
    await logActivity(
      { organizationId: ctx.organizationId, userId: ctx.userId },
      entity,
      { type: parsed.data.type, body: parsed.data.body },
    );
  } catch (err) {
    return fail(err);
  }
  revalidatePath(entity.kind === "contact" ? `/contacts/${entity.id}` : `/deals/${entity.id}`);
  revalidatePath(entity.kind === "contact" ? "/contacts" : "/pipeline");
  return { saved: true };
}

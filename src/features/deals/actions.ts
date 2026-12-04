"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { InvalidStateError, NotFoundError } from "@/server/errors";
import { runWorkflowsSafely } from "@/server/automation/safe";
import {
  createDeal,
  deleteDeal,
  getDeal,
  moveDeal,
  setDealStatus,
  updateDeal,
  type DealStatus,
} from "@/server/services/deals.service";
import { dealSchema, toDealInput } from "./schemas";

export type DealFormState =
  | {
      error?: string;
      fieldErrors?: Partial<Record<"title" | "value" | "stageId" | "contactId" | "expectedCloseOn", string>>;
    }
  | undefined;

export type ActionResult = { error?: string } | undefined;

function fields(formData: FormData): Record<string, string> {
  return Object.fromEntries(
    Array.from(formData.entries()).map(([key, value]) => [key, typeof value === "string" ? value : ""]),
  );
}

function revalidateBoard(dealId?: string) {
  revalidatePath("/pipeline");
  revalidatePath("/dashboard");
  if (dealId) revalidatePath(`/deals/${dealId}`);
}

/** Maps service errors to a message the UI can show; rethrows anything unexpected. */
function toMessage(err: unknown): string {
  if (err instanceof NotFoundError || err instanceof InvalidStateError) return err.message;
  throw err;
}

export async function createDealAction(_prev: DealFormState, formData: FormData): Promise<DealFormState> {
  const ctx = await requireSession();
  const parsed = dealSchema.safeParse(fields(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { error: "Please fix the highlighted fields.", fieldErrors };
  }
  const stageId = parsed.data.stageId ?? "";
  if (!z.uuid().safeParse(stageId).success) {
    return { error: "Please fix the highlighted fields.", fieldErrors: { stageId: "Choose a stage" } };
  }

  let deal;
  try {
    deal = await createDeal(
      { organizationId: ctx.organizationId, userId: ctx.userId },
      { ...toDealInput(parsed.data), stageId },
    );
  } catch (err) {
    return { error: toMessage(err) };
  }
  revalidateBoard(deal.id);
  redirect("/pipeline");
}

export async function updateDealAction(
  id: string,
  _prev: DealFormState,
  formData: FormData,
): Promise<DealFormState> {
  const ctx = await requireSession();
  const parsed = dealSchema.safeParse(fields(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { error: "Please fix the highlighted fields.", fieldErrors };
  }

  try {
    await updateDeal({ organizationId: ctx.organizationId, userId: ctx.userId }, id, toDealInput(parsed.data));
  } catch (err) {
    return { error: toMessage(err) };
  }
  revalidateBoard(id);
  return { error: undefined };
}

export async function moveDealAction(dealId: string, stageId: string): Promise<ActionResult> {
  const ctx = await requireSession();
  const before = await getDeal(ctx.organizationId, dealId);
  try {
    await moveDeal({ organizationId: ctx.organizationId, userId: ctx.userId }, dealId, stageId);
  } catch (err) {
    return { error: toMessage(err) };
  }
  const after = await getDeal(ctx.organizationId, dealId);
  if (before && after && before.stageId !== after.stageId) {
    await runWorkflowsSafely({
      trigger: "deal_stage_entered",
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      dealId,
      contactId: after.contactId,
      stageId: after.stageId,
    });
  }
  revalidateBoard(dealId);
  return undefined;
}

export async function setDealStatusAction(dealId: string, status: DealStatus): Promise<ActionResult> {
  const ctx = await requireSession();
  const before = await getDeal(ctx.organizationId, dealId);
  try {
    await setDealStatus({ organizationId: ctx.organizationId, userId: ctx.userId }, dealId, status);
  } catch (err) {
    return { error: toMessage(err) };
  }
  if (before && before.status !== "won" && status === "won") {
    const after = await getDeal(ctx.organizationId, dealId);
    await runWorkflowsSafely({
      trigger: "deal_won",
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      dealId,
      contactId: after?.contactId ?? null,
    });
  }
  revalidateBoard(dealId);
  return undefined;
}

export async function deleteDealAction(id: string): Promise<void> {
  const ctx = await requireSession();
  try {
    await deleteDeal({ organizationId: ctx.organizationId, userId: ctx.userId }, id);
  } catch (err) {
    if (!(err instanceof NotFoundError)) throw err;
  }
  revalidateBoard(id);
  redirect("/pipeline");
}

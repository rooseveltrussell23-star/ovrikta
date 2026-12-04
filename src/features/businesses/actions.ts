"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { currentSessionTokenHash, requireSession } from "@/server/auth/session";
import { BusinessError, createBusiness, switchBusiness } from "@/server/services/businesses.service";
import { NotFoundError } from "@/server/errors";

export type BusinessActionResult = { error?: string } | undefined;

export async function switchBusinessAction(organizationId: string): Promise<BusinessActionResult> {
  const ctx = await requireSession();
  if (!z.uuid().safeParse(organizationId).success) return { error: "Business not found" };
  const tokenHash = await currentSessionTokenHash();
  if (!tokenHash) return { error: "Please sign in again." };
  try {
    await switchBusiness(ctx.userId, tokenHash, organizationId);
  } catch (err) {
    if (err instanceof NotFoundError) return { error: err.message };
    throw err;
  }
  revalidatePath("/", "layout");
  return undefined;
}

export async function createBusinessAction(
  _prev: BusinessActionResult,
  formData: FormData,
): Promise<BusinessActionResult> {
  const ctx = await requireSession();
  const tokenHash = await currentSessionTokenHash();
  if (!tokenHash) return { error: "Please sign in again." };
  try {
    await createBusiness(ctx.userId, tokenHash, String(formData.get("name") ?? ""));
  } catch (err) {
    if (err instanceof BusinessError) return { error: err.message };
    throw err;
  }
  revalidatePath("/", "layout");
  return undefined;
}

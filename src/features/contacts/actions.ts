"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runWorkflowsSafely } from "@/server/automation/safe";
import { requireSession } from "@/server/auth/session";
import {
  createContact,
  deleteContact,
  NotFoundError,
  updateContact,
} from "@/server/services/contacts.service";
import { contactSchema } from "./schemas";

export type ContactFormState =
  | {
      error?: string;
      saved?: boolean;
      fieldErrors?: Partial<Record<"firstName" | "lastName" | "email" | "phone" | "company" | "source", string>>;
    }
  | undefined;

function fields(formData: FormData): Record<string, string> {
  return Object.fromEntries(
    Array.from(formData.entries()).map(([key, value]) => [key, typeof value === "string" ? value : ""]),
  );
}

function validate(formData: FormData) {
  const parsed = contactSchema.safeParse(fields(formData));
  if (parsed.success) return { data: parsed.data } as const;

  const fieldErrors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const key = String(issue.path[0]);
    fieldErrors[key] ??= issue.message;
  }
  return { state: { error: "Please fix the highlighted fields.", fieldErrors } as ContactFormState } as const;
}

function revalidateContactViews(id?: string) {
  revalidatePath("/contacts");
  revalidatePath("/dashboard");
  if (id) revalidatePath(`/contacts/${id}`);
}

export async function createContactAction(
  _prev: ContactFormState,
  formData: FormData,
): Promise<ContactFormState> {
  const ctx = await requireSession();
  const result = validate(formData);
  if ("state" in result) return result.state;

  const row = await createContact({ organizationId: ctx.organizationId, userId: ctx.userId }, result.data);
  await runWorkflowsSafely({
    trigger: "contact_created",
    organizationId: ctx.organizationId,
    actorId: ctx.userId,
    contactId: row.id,
  });
  revalidateContactViews(row.id);
  redirect(`/contacts/${row.id}`);
}

export async function updateContactAction(
  id: string,
  _prev: ContactFormState,
  formData: FormData,
): Promise<ContactFormState> {
  const ctx = await requireSession();
  const result = validate(formData);
  if ("state" in result) return result.state;

  try {
    await updateContact({ organizationId: ctx.organizationId, userId: ctx.userId }, id, result.data);
  } catch (err) {
    if (err instanceof NotFoundError) return { error: "This contact no longer exists." };
    throw err;
  }
  revalidateContactViews(id);
  return { saved: true };
}

export async function deleteContactAction(id: string): Promise<void> {
  const ctx = await requireSession();
  try {
    await deleteContact({ organizationId: ctx.organizationId, userId: ctx.userId }, id);
  } catch (err) {
    if (!(err instanceof NotFoundError)) throw err;
  }
  revalidateContactViews(id);
  redirect("/contacts");
}

"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/server/auth/session";
import { NotFoundError } from "@/server/errors";
import { InvalidRecipient, sendMessage } from "@/server/services/messaging.service";
import { composeSchema } from "./schemas";

export type ComposeState =
  | {
      error?: string;
      saved?: boolean;
      fieldErrors?: Partial<Record<"channel" | "subject" | "body", string>>;
    }
  | undefined;

function fields(formData: FormData): Record<string, string> {
  return Object.fromEntries(
    Array.from(formData.entries()).map(([key, value]) => [key, typeof value === "string" ? value : ""]),
  );
}

export async function sendMessageAction(
  contactId: string,
  _prev: ComposeState,
  formData: FormData,
): Promise<ComposeState> {
  const ctx = await requireSession();
  const parsed = composeSchema.safeParse(fields(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { error: "Please fix the highlighted fields.", fieldErrors };
  }

  try {
    const row = await sendMessage(
      { organizationId: ctx.organizationId, userId: ctx.userId },
      contactId,
      { channel: parsed.data.channel, subject: parsed.data.subject ?? null, body: parsed.data.body },
    );
    revalidatePath(`/contacts/${contactId}`);
    if (row.status === "failed") {
      return { error: `Message could not be sent: ${row.errorMessage ?? "unknown error"}` };
    }
    return { saved: true };
  } catch (err) {
    if (err instanceof NotFoundError || err instanceof InvalidRecipient) return { error: err.message };
    throw err;
  }
}

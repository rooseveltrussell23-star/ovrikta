import { and, desc, eq, isNull } from "drizzle-orm";
import { writeAudit } from "@/server/audit/audit";
import { getDb } from "@/server/db";
import { NotFoundError } from "@/server/errors";
import { messages, contacts } from "@/server/db/schema";
import { getMessageProvider, type MessageProvider } from "@/server/messaging/provider";
import type { Actor } from "./contacts.service";

export type MessageRow = typeof messages.$inferSelect;
export type Channel = "sms" | "email";

export type ComposeInput = {
  channel: Channel;
  subject: string | null;
  body: string;
};

/**
 * Sends a message to a contact and records the outcome. The row is written
 * first as "queued", then updated to "sent" or "failed", so every attempt
 * leaves a trace even when the provider errors.
 */
export async function sendMessage(
  actor: Actor,
  contactId: string,
  input: ComposeInput,
  provider: MessageProvider = getMessageProvider(),
): Promise<MessageRow> {
  const db = getDb();

  const [contact] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, contactId), eq(contacts.organizationId, actor.organizationId), isNull(contacts.deletedAt)))
    .limit(1);
  if (!contact) throw new NotFoundError("Contact not found");

  const to = input.channel === "sms" ? contact.phone : contact.email;
  if (!to) {
    throw new InvalidRecipient(
      input.channel === "sms" ? "This contact has no phone number." : "This contact has no email address.",
    );
  }
  // Opt-outs are checked before anything is recorded or sent.
  const optedOut = input.channel === "sms" ? contact.smsOptedOutAt : contact.emailOptedOutAt;
  if (optedOut) {
    throw new InvalidRecipient(
      input.channel === "sms" ? "This contact has opted out of SMS." : "This contact has unsubscribed from email.",
    );
  }

  const [queued] = await db
    .insert(messages)
    .values({
      organizationId: actor.organizationId,
      contactId,
      actorId: actor.userId,
      channel: input.channel,
      toAddress: to,
      subject: input.channel === "email" ? input.subject : null,
      body: input.body,
      providerName: provider.name,
      status: "queued",
    })
    .returning();

  let result: { providerMessageId: string } | null = null;
  let failure: string | null = null;
  try {
    result = await provider.send({
      channel: input.channel,
      to,
      subject: queued.subject,
      body: input.body,
    });
  } catch (err) {
    failure = err instanceof Error ? err.message : "Delivery failed";
  }

  const [updated] = await db
    .update(messages)
    .set(
      result
        ? { status: "sent", providerMessageId: result.providerMessageId, sentAt: new Date() }
        : { status: "failed", errorMessage: failure },
    )
    .where(eq(messages.id, queued.id))
    .returning();

  await writeAudit(db, {
    organizationId: actor.organizationId,
    actorId: actor.userId,
    action: result ? "message.sent" : "message.failed",
    entity: "contact",
    entityId: contactId,
    diff: { channel: input.channel, provider: provider.name },
  });

  return updated;
}

export class InvalidRecipient extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidRecipient";
  }
}

export async function listMessages(organizationId: string, contactId: string, limit = 50): Promise<MessageRow[]> {
  return getDb()
    .select()
    .from(messages)
    .where(and(eq(messages.organizationId, organizationId), eq(messages.contactId, contactId)))
    .orderBy(desc(messages.createdAt))
    .limit(limit);
}

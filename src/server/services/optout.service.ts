import { and, eq, isNull, or } from "drizzle-orm";
import { writeAudit } from "@/server/audit/audit";
import { getDb } from "@/server/db";
import { contacts } from "@/server/db/schema";
import type { Actor } from "./contacts.service";

/** Words that mean "stop messaging me" when a contact replies to an SMS. */
export const STOP_KEYWORDS = ["STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT"] as const;

export type Channel = "sms" | "email";

/** True when an inbound SMS body is an opt-out request. Case and surrounding space are ignored. */
export function isStopMessage(body: string): boolean {
  return (STOP_KEYWORDS as readonly string[]).includes(body.trim().toUpperCase());
}

/** Keeps digits and a leading plus, so "+1 (555) 010-0123" and "+15550100123" match. */
export function normalisePhone(value: string): string {
  const trimmed = value.trim();
  const digits = trimmed.replace(/[^0-9]/g, "");
  return trimmed.startsWith("+") ? `+${digits}` : digits;
}

/**
 * Applies an SMS opt-out from a phone number. A number can belong to contacts in
 * several businesses, and a STOP reply is a request to stop everywhere, so every
 * matching contact is opted out. Returns how many contacts were updated.
 */
export async function recordSmsStop(fromNumber: string): Promise<number> {
  const target = normalisePhone(fromNumber);
  if (target.replace(/[^0-9]/g, "").length < 7) return 0;

  const rows = await getDb()
    .update(contacts)
    .set({ smsOptedOutAt: new Date() })
    .where(
      and(
        or(eq(contacts.phone, target), eq(contacts.phone, target.replace(/^\+/, ""))),
        isNull(contacts.smsOptedOutAt),
      ),
    )
    .returning({ id: contacts.id, organizationId: contacts.organizationId });

  for (const row of rows) {
    await writeAudit(getDb(), {
      organizationId: row.organizationId,
      actorId: null,
      action: "contact.sms_opted_out",
      entity: "contact",
      entityId: row.id,
      diff: { source: "inbound_stop" },
    });
  }
  return rows.length;
}

/** Staff record an opt-out or resubscribe when a contact asks in another way. */
export async function setOptOut(actor: Actor, contactId: string, channel: Channel, optedOut: boolean): Promise<void> {
  const stamp = optedOut ? new Date() : null;
  const change = channel === "sms" ? { smsOptedOutAt: stamp } : { emailOptedOutAt: stamp };
  const [row] = await getDb()
    .update(contacts)
    .set(change)
    .where(and(eq(contacts.id, contactId), eq(contacts.organizationId, actor.organizationId), isNull(contacts.deletedAt)))
    .returning({ id: contacts.id });
  if (!row) throw new Error("Contact not found");

  await writeAudit(getDb(), {
    organizationId: actor.organizationId,
    actorId: actor.userId,
    action: optedOut ? "contact.opted_out" : "contact.opted_in",
    entity: "contact",
    entityId: contactId,
    diff: { channel },
  });
}

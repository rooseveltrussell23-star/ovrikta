import { and, desc, eq, isNull } from "drizzle-orm";
import { writeAudit } from "@/server/audit/audit";
import { getDb } from "@/server/db";
import { NotFoundError } from "@/server/errors";
import { activities, contacts, deals } from "@/server/db/schema";
import type { Actor } from "./contacts.service";

export type ActivityType = "note" | "call" | "email" | "meeting";
export type ActivityRow = typeof activities.$inferSelect;
export type ActivityEntity = { kind: "contact"; id: string } | { kind: "deal"; id: string };

export async function logActivity(
  actor: Actor,
  entity: ActivityEntity,
  input: { type: ActivityType; body: string },
): Promise<ActivityRow> {
  return getDb().transaction(async (tx) => {
    let contactId: string | null = null;
    let dealId: string | null = null;

    if (entity.kind === "contact") {
      const [contact] = await tx
        .select({ id: contacts.id })
        .from(contacts)
        .where(
          and(eq(contacts.id, entity.id), eq(contacts.organizationId, actor.organizationId), isNull(contacts.deletedAt)),
        )
        .limit(1);
      if (!contact) throw new NotFoundError("Contact not found");
      contactId = contact.id;
    } else {
      const [deal] = await tx
        .select({ id: deals.id, contactId: deals.contactId })
        .from(deals)
        .where(and(eq(deals.id, entity.id), eq(deals.organizationId, actor.organizationId), isNull(deals.deletedAt)))
        .limit(1);
      if (!deal) throw new NotFoundError("Deal not found");
      dealId = deal.id;
      // Deal activity also appears on the linked contact's timeline.
      contactId = deal.contactId;
    }

    const [row] = await tx
      .insert(activities)
      .values({
        organizationId: actor.organizationId,
        contactId,
        dealId,
        actorId: actor.userId,
        type: input.type,
        body: input.body,
      })
      .returning();

    await writeAudit(tx, {
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "activity.logged",
      entity: entity.kind,
      entityId: entity.id,
      diff: { type: input.type },
    });
    return row;
  });
}

/** Timeline for a contact (includes activity logged on their deals) or a deal. */
export async function listActivities(
  organizationId: string,
  entity: ActivityEntity,
  limit = 50,
): Promise<ActivityRow[]> {
  const scope =
    entity.kind === "contact"
      ? and(eq(activities.organizationId, organizationId), eq(activities.contactId, entity.id))
      : and(eq(activities.organizationId, organizationId), eq(activities.dealId, entity.id));

  return getDb()
    .select()
    .from(activities)
    .where(scope)
    .orderBy(desc(activities.occurredAt))
    .limit(limit);
}

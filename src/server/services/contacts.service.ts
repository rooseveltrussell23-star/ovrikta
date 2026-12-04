import { and, asc, count, desc, eq, gte, ilike, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { toContactRecord, type ContactInput } from "@/features/contacts/schemas";
import { escapeLike } from "@/lib/utils";
import { writeAudit } from "@/server/audit/audit";
import { getDb } from "@/server/db";
import { NotFoundError } from "@/server/errors";
import { contacts } from "@/server/db/schema";

export const PAGE_SIZE = 20;

/** Every method takes the organization explicitly; callers can never read across tenants. */
export type Actor = { organizationId: string; userId: string };

const uuid = z.uuid();

export type ContactRow = typeof contacts.$inferSelect;

export async function listContacts(
  organizationId: string,
  opts: { query?: string; page?: number } = {},
) {
  const db = getDb();
  const query = opts.query?.trim() ?? "";
  const page = Math.max(1, Math.floor(opts.page ?? 1));

  const search = query
    ? or(
        ilike(contacts.firstName, `%${escapeLike(query)}%`),
        ilike(contacts.lastName, `%${escapeLike(query)}%`),
        ilike(contacts.email, `%${escapeLike(query)}%`),
        ilike(contacts.company, `%${escapeLike(query)}%`),
      )
    : undefined;

  const where = and(
    eq(contacts.organizationId, organizationId),
    isNull(contacts.deletedAt),
    search,
  );

  const [rows, [totalRow]] = await Promise.all([
    db
      .select()
      .from(contacts)
      .where(where)
      .orderBy(desc(contacts.createdAt))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({ total: count() }).from(contacts).where(where),
  ]);

  const total = Number(totalRow?.total ?? 0);
  return {
    rows,
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    query,
  };
}

export async function getContact(organizationId: string, id: string): Promise<ContactRow | null> {
  if (!uuid.safeParse(id).success) return null;

  const [row] = await getDb()
    .select()
    .from(contacts)
    .where(
      and(eq(contacts.id, id), eq(contacts.organizationId, organizationId), isNull(contacts.deletedAt)),
    )
    .limit(1);
  return row ?? null;
}

export async function createContact(actor: Actor, input: ContactInput): Promise<ContactRow> {
  return getDb().transaction(async (tx) => {
    const [row] = await tx
      .insert(contacts)
      .values({
        ...toContactRecord(input),
        organizationId: actor.organizationId,
        ownerId: actor.userId,
      })
      .returning();

    await writeAudit(tx, {
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "contact.created",
      entity: "contact",
      entityId: row.id,
      diff: { after: { firstName: row.firstName, lastName: row.lastName, email: row.email } },
    });
    return row;
  });
}

export { NotFoundError };

export async function updateContact(actor: Actor, id: string, input: ContactInput): Promise<ContactRow> {
  return getDb().transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(contacts)
      .where(
        and(
          eq(contacts.id, id),
          eq(contacts.organizationId, actor.organizationId),
          isNull(contacts.deletedAt),
        ),
      )
      .limit(1);
    if (!existing) throw new NotFoundError();

    const next = toContactRecord(input);
    const [row] = await tx
      .update(contacts)
      .set({ ...next, updatedAt: new Date() })
      .where(eq(contacts.id, id))
      .returning();

    const changed = Object.keys(next).filter(
      (key) => existing[key as keyof typeof next] !== next[key as keyof typeof next],
    );
    await writeAudit(tx, {
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "contact.updated",
      entity: "contact",
      entityId: id,
      diff: { changedFields: changed },
    });
    return row;
  });
}

/** Soft delete: the row is kept for audit and recovery; it disappears from all queries. */
export async function deleteContact(actor: Actor, id: string): Promise<void> {
  await getDb().transaction(async (tx) => {
    const [row] = await tx
      .update(contacts)
      .set({ deletedAt: new Date() })
      .where(
        and(
          eq(contacts.id, id),
          eq(contacts.organizationId, actor.organizationId),
          isNull(contacts.deletedAt),
        ),
      )
      .returning({ id: contacts.id });
    if (!row) throw new NotFoundError();

    await writeAudit(tx, {
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "contact.deleted",
      entity: "contact",
      entityId: id,
    });
  });
}

/** Compact list for pickers such as the deal form. */
export async function listContactOptions(organizationId: string) {
  return getDb()
    .select({ id: contacts.id, firstName: contacts.firstName, lastName: contacts.lastName })
    .from(contacts)
    .where(and(eq(contacts.organizationId, organizationId), isNull(contacts.deletedAt)))
    .orderBy(asc(contacts.firstName))
    .limit(500);
}

export async function getDashboardStats(organizationId: string) {
  const db = getDb();
  const live = and(eq(contacts.organizationId, organizationId), isNull(contacts.deletedAt));
  const [[totalRow], [weekRow], recent] = await Promise.all([
    db.select({ total: count() }).from(contacts).where(live),
    db
      .select({ total: count() })
      .from(contacts)
      .where(and(live, gte(contacts.createdAt, sql`now() - interval '7 days'`))),
    db.select().from(contacts).where(live).orderBy(desc(contacts.createdAt)).limit(5),
  ]);

  return {
    total: Number(totalRow?.total ?? 0),
    addedThisWeek: Number(weekRow?.total ?? 0),
    recent,
  };
}

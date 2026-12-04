import { and, asc, count, desc, eq, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { writeAudit } from "@/server/audit/audit";
import { getDb } from "@/server/db";
import { NotFoundError } from "@/server/errors";
import { contacts, deals, tasks } from "@/server/db/schema";
import type { Actor } from "./contacts.service";

export type TaskRow = typeof tasks.$inferSelect;

export type TaskInput = {
  title: string;
  dueOn: string | null;
  contactId: string | null;
  dealId: string | null;
};

/** Current date in the database's time zone, so "overdue" matches stored due dates. */
export async function getToday(): Promise<string> {
  const rows = await getDb().execute<{ today: string }>(sql`select current_date::text as today`);
  return rows[0].today;
}

async function assertLinks(organizationId: string, input: Pick<TaskInput, "contactId" | "dealId">) {
  const db = getDb();
  if (input.contactId) {
    const [row] = await db
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(eq(contacts.id, input.contactId), eq(contacts.organizationId, organizationId), isNull(contacts.deletedAt)))
      .limit(1);
    if (!row) throw new NotFoundError("Contact not found");
  }
  if (input.dealId) {
    const [row] = await db
      .select({ id: deals.id })
      .from(deals)
      .where(and(eq(deals.id, input.dealId), eq(deals.organizationId, organizationId), isNull(deals.deletedAt)))
      .limit(1);
    if (!row) throw new NotFoundError("Deal not found");
  }
}

export async function createTask(actor: Actor, input: TaskInput): Promise<TaskRow> {
  await assertLinks(actor.organizationId, input);
  return getDb().transaction(async (tx) => {
    const [row] = await tx
      .insert(tasks)
      .values({
        organizationId: actor.organizationId,
        assigneeId: actor.userId,
        title: input.title,
        dueOn: input.dueOn,
        contactId: input.contactId,
        dealId: input.dealId,
      })
      .returning();

    await writeAudit(tx, {
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "task.created",
      entity: "task",
      entityId: row.id,
      diff: { dueOn: row.dueOn },
    });
    return row;
  });
}

/** Marks a task done, or reopens it. */
export async function setTaskCompleted(actor: Actor, id: string, completed: boolean): Promise<void> {
  await getDb().transaction(async (tx) => {
    const [row] = await tx
      .update(tasks)
      .set({ completedAt: completed ? new Date() : null, updatedAt: new Date() })
      .where(and(eq(tasks.id, id), eq(tasks.organizationId, actor.organizationId), isNull(tasks.deletedAt)))
      .returning({ id: tasks.id });
    if (!row) throw new NotFoundError("Task not found");

    await writeAudit(tx, {
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: completed ? "task.completed" : "task.reopened",
      entity: "task",
      entityId: id,
    });
  });
}

export async function deleteTask(actor: Actor, id: string): Promise<void> {
  await getDb().transaction(async (tx) => {
    const [row] = await tx
      .update(tasks)
      .set({ deletedAt: new Date() })
      .where(and(eq(tasks.id, id), eq(tasks.organizationId, actor.organizationId), isNull(tasks.deletedAt)))
      .returning({ id: tasks.id });
    if (!row) throw new NotFoundError("Task not found");

    await writeAudit(tx, {
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "task.deleted",
      entity: "task",
      entityId: id,
    });
  });
}

export type TaskListItem = {
  id: string;
  title: string;
  dueOn: string | null;
  completedAt: Date | null;
  contactId: string | null;
  contactName: string | null;
  dealId: string | null;
  dealTitle: string | null;
};

const itemColumns = {
  id: tasks.id,
  title: tasks.title,
  dueOn: tasks.dueOn,
  completedAt: tasks.completedAt,
  contactId: tasks.contactId,
  contactFirstName: contacts.firstName,
  contactLastName: contacts.lastName,
  dealId: tasks.dealId,
  dealTitle: deals.title,
};

function toItem(row: {
  id: string;
  title: string;
  dueOn: string | null;
  completedAt: Date | null;
  contactId: string | null;
  contactFirstName: string | null;
  contactLastName: string | null;
  dealId: string | null;
  dealTitle: string | null;
}): TaskListItem {
  return {
    id: row.id,
    title: row.title,
    dueOn: row.dueOn,
    completedAt: row.completedAt,
    contactId: row.contactId,
    contactName: row.contactFirstName ? `${row.contactFirstName} ${row.contactLastName ?? ""}`.trim() : null,
    dealId: row.dealId,
    dealTitle: row.dealTitle,
  };
}

/** Open tasks grouped by urgency, plus the most recently completed ones. */
export async function getTaskBoard(organizationId: string) {
  const db = getDb();
  const today = await getToday();
  const live = and(eq(tasks.organizationId, organizationId), isNull(tasks.deletedAt));

  const [openRows, doneRows] = await Promise.all([
    db
      .select(itemColumns)
      .from(tasks)
      .leftJoin(contacts, eq(contacts.id, tasks.contactId))
      .leftJoin(deals, eq(deals.id, tasks.dealId))
      .where(and(live, isNull(tasks.completedAt)))
      .orderBy(asc(tasks.dueOn), asc(tasks.createdAt)),
    db
      .select(itemColumns)
      .from(tasks)
      .leftJoin(contacts, eq(contacts.id, tasks.contactId))
      .leftJoin(deals, eq(deals.id, tasks.dealId))
      .where(and(live, isNotNull(tasks.completedAt)))
      .orderBy(desc(tasks.completedAt))
      .limit(20),
  ]);

  const open = openRows.map(toItem);
  return {
    today,
    overdue: open.filter((t) => t.dueOn !== null && t.dueOn < today),
    dueToday: open.filter((t) => t.dueOn === today),
    upcoming: open.filter((t) => t.dueOn !== null && t.dueOn > today),
    undated: open.filter((t) => t.dueOn === null),
    completed: doneRows.map(toItem),
  };
}

/** Open tasks due today or earlier, for the dashboard. */
export async function countDueTasks(organizationId: string): Promise<number> {
  const [row] = await getDb()
    .select({ total: count() })
    .from(tasks)
    .where(
      and(
        eq(tasks.organizationId, organizationId),
        isNull(tasks.deletedAt),
        isNull(tasks.completedAt),
        lte(tasks.dueOn, sql`current_date`),
      ),
    );
  return Number(row?.total ?? 0);
}

import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/server/db";
import { activities, auditLog, deals, organizations, tasks, users } from "@/server/db/schema";
import { NotFoundError } from "@/server/errors";
import { listActivities, logActivity } from "@/server/services/activities.service";
import { registerAccount } from "@/server/services/accounts.service";
import { createContact } from "@/server/services/contacts.service";
import { createDeal } from "@/server/services/deals.service";
import { listStages } from "@/server/services/pipeline.service";
import {
  countDueTasks,
  createTask,
  deleteTask,
  getTaskBoard,
  getToday,
  setTaskCompleted,
} from "@/server/services/tasks.service";

/**
 * Integration tests against the local dev database. Each run creates two
 * isolated organizations and removes them afterwards.
 */
describe("tasks and activities (tenant-scoped)", () => {
  const suffix = randomUUID().slice(0, 8);
  let a: { userId: string; organizationId: string };
  let b: { userId: string; organizationId: string };
  let contactId: string;
  let dealId: string;

  beforeAll(async () => {
    const first = await registerAccount({
      name: "Task Owner A",
      email: `task-a-${suffix}@test.invalid`,
      password: "password-a-123",
      organizationName: "Tasks Org A",
    });
    const second = await registerAccount({
      name: "Task Owner B",
      email: `task-b-${suffix}@test.invalid`,
      password: "password-b-123",
      organizationName: "Tasks Org B",
    });
    if (!first.ok || !second.ok) throw new Error("Failed to create test accounts");
    a = { userId: first.userId, organizationId: first.organizationId };
    b = { userId: second.userId, organizationId: second.organizationId };

    const actor = { organizationId: a.organizationId, userId: a.userId };
    const contact = await createContact(actor, {
      firstName: "Rosalind",
      lastName: "Franklin",
      email: "",
      phone: "",
      company: "",
      source: "",
    });
    contactId = contact.id;
    const [lead] = await listStages(a.organizationId);
    const created = await createDeal(actor, {
      title: "Lab equipment",
      valueCents: 500000,
      contactId,
      expectedCloseOn: null,
      stageId: lead.id,
    });
    dealId = created.id;
  });

  afterAll(async () => {
    const db = getDb();
    for (const org of [a, b]) {
      await db.delete(activities).where(eq(activities.organizationId, org.organizationId));
      await db.delete(tasks).where(eq(tasks.organizationId, org.organizationId));
      await db.delete(deals).where(eq(deals.organizationId, org.organizationId));
      await db.delete(auditLog).where(eq(auditLog.organizationId, org.organizationId));
      await db.delete(organizations).where(eq(organizations.id, org.organizationId));
      await db.delete(users).where(eq(users.id, org.userId));
    }
  });

  it("reads today from the database as an ISO date", async () => {
    expect(await getToday()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("groups open tasks into overdue, today, upcoming and undated", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    const today = await getToday();
    const yesterday = shiftDays(today, -1);
    const tomorrow = shiftDays(today, 1);

    await createTask(actor, { title: "Late", dueOn: yesterday, contactId: null, dealId: null });
    await createTask(actor, { title: "Now", dueOn: today, contactId: null, dealId: null });
    await createTask(actor, { title: "Later", dueOn: tomorrow, contactId: contactId, dealId: null });
    await createTask(actor, { title: "Someday", dueOn: null, contactId: null, dealId: dealId });

    const board = await getTaskBoard(a.organizationId);
    expect(board.overdue.map((t) => t.title)).toContain("Late");
    expect(board.dueToday.map((t) => t.title)).toEqual(["Now"]);
    expect(board.upcoming.map((t) => t.title)).toContain("Later");
    expect(board.undated.map((t) => t.title)).toContain("Someday");

    const later = board.upcoming.find((t) => t.title === "Later");
    expect(later?.contactName).toBe("Rosalind Franklin");
    const someday = board.undated.find((t) => t.title === "Someday");
    expect(someday?.dealTitle).toBe("Lab equipment");
  });

  it("counts tasks due today or earlier for the dashboard", async () => {
    const count = await countDueTasks(a.organizationId);
    expect(count).toBe(2); // "Late" and "Now" from the previous test
  });

  it("completes and reopens a task, moving it between open and completed lists", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    const created = await createTask(actor, { title: "Toggle me", dueOn: null, contactId: null, dealId: null });

    await setTaskCompleted(actor, created.id, true);
    let board = await getTaskBoard(a.organizationId);
    expect(board.completed.map((t) => t.id)).toContain(created.id);
    expect(board.undated.map((t) => t.id)).not.toContain(created.id);

    await setTaskCompleted(actor, created.id, false);
    board = await getTaskBoard(a.organizationId);
    expect(board.undated.map((t) => t.id)).toContain(created.id);
  });

  it("refuses to link a task to another organization's contact", async () => {
    const actorB = { organizationId: b.organizationId, userId: b.userId };
    await expect(
      createTask(actorB, { title: "Cross", dueOn: null, contactId, dealId: null }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("does not let another organization complete or delete a task", async () => {
    const actorA = { organizationId: a.organizationId, userId: a.userId };
    const actorB = { organizationId: b.organizationId, userId: b.userId };
    const created = await createTask(actorA, { title: "Mine only", dueOn: null, contactId: null, dealId: null });

    await expect(setTaskCompleted(actorB, created.id, true)).rejects.toBeInstanceOf(NotFoundError);
    await expect(deleteTask(actorB, created.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("soft-deletes a task", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    const created = await createTask(actor, { title: "Bin me", dueOn: null, contactId: null, dealId: null });
    await deleteTask(actor, created.id);

    const board = await getTaskBoard(a.organizationId);
    expect(board.undated.map((t) => t.id)).not.toContain(created.id);
    const [row] = await getDb().select().from(tasks).where(eq(tasks.id, created.id));
    expect(row?.deletedAt).toBeInstanceOf(Date);
  });

  it("logs a call on a contact and shows it on that contact's timeline", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    await logActivity(actor, { kind: "contact", id: contactId }, { type: "call", body: "Discussed sample logistics." });

    const timeline = await listActivities(a.organizationId, { kind: "contact", id: contactId });
    expect(timeline[0]?.type).toBe("call");
    expect(timeline[0]?.body).toBe("Discussed sample logistics.");
  });

  it("logs activity on a deal and mirrors it to the linked contact", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    await logActivity(actor, { kind: "deal", id: dealId }, { type: "email", body: "Sent the quote." });

    const dealTimeline = await listActivities(a.organizationId, { kind: "deal", id: dealId });
    expect(dealTimeline.map((x) => x.body)).toContain("Sent the quote.");

    const contactTimeline = await listActivities(a.organizationId, { kind: "contact", id: contactId });
    expect(contactTimeline.map((x) => x.body)).toContain("Sent the quote.");
  });

  it("does not log activity against another organization's contact or deal", async () => {
    const actorB = { organizationId: b.organizationId, userId: b.userId };
    await expect(
      logActivity(actorB, { kind: "contact", id: contactId }, { type: "note", body: "Sneaky" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      logActivity(actorB, { kind: "deal", id: dealId }, { type: "note", body: "Sneaky" }),
    ).rejects.toBeInstanceOf(NotFoundError);

    await expect(listActivities(b.organizationId, { kind: "contact", id: contactId })).resolves.toEqual([]);
  });
});

/** Shifts an ISO calendar date by whole days without involving time zones. */
function shiftDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

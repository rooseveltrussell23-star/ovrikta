import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/server/db";
import { activities, auditLog, contacts, deals, messages, organizations, tasks, users, workflowRuns, workflows } from "@/server/db/schema";
import { runWorkflows } from "@/server/automation/engine";
import { addDaysIso } from "@/lib/dates";
import { registerAccount } from "@/server/services/accounts.service";
import { listActivities } from "@/server/services/activities.service";
import { createContact } from "@/server/services/contacts.service";
import { createDeal, moveDeal, setDealStatus } from "@/server/services/deals.service";
import { listStages } from "@/server/services/pipeline.service";
import { createWorkflow, deleteWorkflow, listRecentRuns, setWorkflowEnabled } from "@/server/services/workflows.service";
import { getToday } from "@/server/services/tasks.service";

/**
 * Integration tests against the local dev database. Each run creates two
 * isolated organizations and removes them afterwards.
 */
describe("automations", () => {
  const suffix = randomUUID().slice(0, 8);
  let a: { userId: string; organizationId: string };
  let b: { userId: string; organizationId: string };
  let contactId: string;
  let stageIds: string[];

  beforeAll(async () => {
    const first = await registerAccount({
      name: "Auto Owner A",
      email: `auto-a-${suffix}@test.invalid`,
      password: "password-a-123",
      organizationName: "Auto Org A",
    });
    const second = await registerAccount({
      name: "Auto Owner B",
      email: `auto-b-${suffix}@test.invalid`,
      password: "password-b-123",
      organizationName: "Auto Org B",
    });
    if (!first.ok || !second.ok) throw new Error("Failed to create test accounts");
    a = { userId: first.userId, organizationId: first.organizationId };
    b = { userId: second.userId, organizationId: second.organizationId };

    const actor = { organizationId: a.organizationId, userId: a.userId };
    const contact = await createContact(actor, {
      firstName: "Katherine",
      lastName: "Johnson",
      email: "",
      phone: "",
      company: "",
      source: "",
    });
    contactId = contact.id;
    stageIds = (await listStages(a.organizationId)).map((s) => s.id);
  });

  afterAll(async () => {
    const db = getDb();
    for (const org of [a, b]) {
      await db.delete(workflowRuns).where(eq(workflowRuns.organizationId, org.organizationId));
      await db.delete(workflows).where(eq(workflows.organizationId, org.organizationId));
      await db.delete(activities).where(eq(activities.organizationId, org.organizationId));
      await db.delete(tasks).where(eq(tasks.organizationId, org.organizationId));
      await db.delete(messages).where(eq(messages.organizationId, org.organizationId));
      await db.delete(deals).where(eq(deals.organizationId, org.organizationId));
      await db.delete(auditLog).where(eq(auditLog.organizationId, org.organizationId));
      await db.delete(organizations).where(eq(organizations.id, org.organizationId));
      await db.delete(users).where(eq(users.id, org.userId));
    }
  });

  it("creates a task with a due date offset when a deal enters the trigger stage", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    const rule = await createWorkflow(actor, {
      name: "Prep proposal",
      trigger: "deal_stage_entered",
      triggerStageId: stageIds[2], // Proposal
      action: "create_task",
      actionText: "Draft the proposal",
      dueInDays: 2,
    });

    const deal = await createDeal(actor, {
      title: "Orbital study",
      valueCents: 100000,
      contactId,
      expectedCloseOn: null,
      stageId: stageIds[0],
    });

    await moveDeal(actor, deal.id, stageIds[2]);
    await runWorkflows({
      trigger: "deal_stage_entered",
      organizationId: a.organizationId,
      actorId: a.userId,
      dealId: deal.id,
      contactId,
      stageId: stageIds[2],
    });

    const created = await getDb().select().from(tasks).where(eq(tasks.title, "Draft the proposal"));
    expect(created).toHaveLength(1);
    expect(created[0].dueOn).toBe(addDaysIso(await getToday(), 2));
    expect(created[0].dealId).toBe(deal.id);
    expect(created[0].contactId).toBe(contactId);

    const runs = await getDb().select().from(workflowRuns).where(eq(workflowRuns.workflowId, rule.id));
    expect(runs.map((r) => r.status)).toEqual(["success"]);
  });

  it("ignores the rule for other stages", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    await runWorkflows({
      trigger: "deal_stage_entered",
      organizationId: a.organizationId,
      actorId: a.userId,
      dealId: randomUUID(),
      contactId,
      stageId: stageIds[1], // Qualified, not the trigger stage
    });
    const created = await getDb().select().from(tasks).where(eq(tasks.title, "Draft the proposal"));
    expect(created).toHaveLength(1);
    expect(actor.userId).toBeDefined();
  });

  it("does not run disabled automations", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    const rule = await createWorkflow(actor, {
      name: "Thank you note",
      trigger: "contact_created",
      triggerStageId: null,
      action: "log_note",
      actionText: "Welcome logged automatically",
      dueInDays: null,
    });
    await setWorkflowEnabled(actor, rule.id, false);

    await runWorkflows({ trigger: "contact_created", organizationId: a.organizationId, actorId: a.userId, contactId });

    const notes = await listActivities(a.organizationId, { kind: "contact", id: contactId });
    expect(notes.map((n) => n.body)).not.toContain("Welcome logged automatically");
  });

  it("logs a note on the contact when a contact is created", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    await setWorkflowEnabled(actor, (await getDb().select().from(workflows).where(eq(workflows.name, "Thank you note")))[0].id, true);

    await runWorkflows({ trigger: "contact_created", organizationId: a.organizationId, actorId: a.userId, contactId });

    const notes = await listActivities(a.organizationId, { kind: "contact", id: contactId });
    expect(notes.map((n) => n.body)).toContain("Welcome logged automatically");
  });

  it("fires on deal won and records a failed run without blocking others", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    // A task with a due offset cannot fail, so force a failure by linking to a deleted deal.
    const broken = await createWorkflow(actor, {
      name: "Broken rule",
      trigger: "deal_won",
      triggerStageId: null,
      action: "create_task",
      actionText: "Will fail",
      dueInDays: null,
    });
    await createWorkflow(actor, {
      name: "Win celebration",
      trigger: "deal_won",
      triggerStageId: null,
      action: "log_note",
      actionText: "Deal won, celebrate",
      dueInDays: null,
    });

    const deal = await createDeal(actor, {
      title: "Won deal",
      valueCents: 50000,
      contactId,
      expectedCloseOn: null,
      stageId: stageIds[0],
    });
    await setDealStatus(actor, deal.id, "won");

    // Soft-delete the contact so the "create task" rule fails its link check,
    // while the deal stays live so the "log note" rule can still succeed.
    await getDb().update(contacts).set({ deletedAt: new Date() }).where(eq(contacts.id, contactId));

    await runWorkflows({
      trigger: "deal_won",
      organizationId: a.organizationId,
      actorId: a.userId,
      dealId: deal.id,
      contactId,
    });

    const runs = await getDb().select().from(workflowRuns).where(eq(workflowRuns.workflowId, broken.id));
    expect(runs[0]?.status).toBe("failed");
    expect(runs[0]?.error).toMatch(/not found/i);

    const notes = await listActivities(a.organizationId, { kind: "deal", id: deal.id });
    expect(notes.map((n) => n.body)).toContain("Deal won, celebrate");
  });

  it("refuses a stage trigger that belongs to another organization", async () => {
    const actorB = { organizationId: b.organizationId, userId: b.userId };
    const stagesA = stageIds;
    await expect(
      createWorkflow(actorB, {
        name: "Cross org",
        trigger: "deal_stage_entered",
        triggerStageId: stagesA[0],
        action: "log_note",
        actionText: "Nope",
        dueInDays: null,
      }),
    ).rejects.toThrow(/not found/i);
  });

  it("lists recent runs for the organization only and deletes rules", async () => {
    const runsA = await listRecentRuns(a.organizationId);
    expect(runsA.length).toBeGreaterThan(0);
    const runsB = await listRecentRuns(b.organizationId);
    expect(runsB).toEqual([]);

    const actor = { organizationId: a.organizationId, userId: a.userId };
    const rule = await createWorkflow(actor, {
      name: "Temporary",
      trigger: "contact_created",
      triggerStageId: null,
      action: "log_note",
      actionText: "temp",
      dueInDays: null,
    });
    await deleteWorkflow(actor, rule.id);
    const [gone] = await getDb().select().from(workflows).where(eq(workflows.id, rule.id));
    expect(gone).toBeUndefined();
  });
});

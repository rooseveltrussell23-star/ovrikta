import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/server/db";
import { auditLog, deals, memberships, organizations, pipelines, pipelineStages, users } from "@/server/db/schema";
import { InvalidStateError, NotFoundError } from "@/server/errors";
import { registerAccount } from "@/server/services/accounts.service";
import { createContact } from "@/server/services/contacts.service";
import {
  createDeal,
  deleteDeal,
  getDeal,
  getWonTotals,
  moveDeal,
  setDealStatus,
  updateDeal,
} from "@/server/services/deals.service";
import { getPipelineBoard, listStages } from "@/server/services/pipeline.service";

/**
 * Integration tests against the local dev database. Each run creates two
 * isolated organizations and removes them afterwards.
 */
const deal = (overrides: Partial<{ title: string; valueCents: number; contactId: string | null; expectedCloseOn: string | null }> = {}) => ({
  title: "Website redesign",
  valueCents: 250000,
  contactId: null,
  expectedCloseOn: null,
  ...overrides,
});

describe("pipeline and deals (tenant-scoped)", () => {
  const suffix = randomUUID().slice(0, 8);
  let a: { userId: string; organizationId: string };
  let b: { userId: string; organizationId: string };

  beforeAll(async () => {
    const first = await registerAccount({
      name: "Deal Owner A",
      email: `deal-a-${suffix}@test.invalid`,
      password: "password-a-123",
      organizationName: "Deals Org A",
    });
    const second = await registerAccount({
      name: "Deal Owner B",
      email: `deal-b-${suffix}@test.invalid`,
      password: "password-b-123",
      organizationName: "Deals Org B",
    });
    if (!first.ok || !second.ok) throw new Error("Failed to create test accounts");
    a = { userId: first.userId, organizationId: first.organizationId };
    b = { userId: second.userId, organizationId: second.organizationId };
  });

  afterAll(async () => {
    const db = getDb();
    for (const org of [a, b]) {
      await db.delete(deals).where(eq(deals.organizationId, org.organizationId));
      await db.delete(auditLog).where(eq(auditLog.organizationId, org.organizationId));
      await db.delete(organizations).where(eq(organizations.id, org.organizationId));
      await db.delete(users).where(eq(users.id, org.userId));
    }
  });

  it("creates a default pipeline with four ordered stages on first use", async () => {
    const stages = await listStages(a.organizationId);
    expect(stages.map((s) => s.name)).toEqual(["Lead", "Qualified", "Proposal", "Negotiation"]);
    expect(stages.map((s) => s.position)).toEqual([0, 1, 2, 3]);

    const pipelineCount = await getDb()
      .select({ id: pipelines.id })
      .from(pipelines)
      .where(eq(pipelines.organizationId, a.organizationId));
    expect(pipelineCount).toHaveLength(1);
  });

  it("creates a deal in a stage and appends it to that stage", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    const [lead] = await listStages(a.organizationId);
    const first = await createDeal(actor, { ...deal({ title: "First" }), stageId: lead.id });
    const second = await createDeal(actor, { ...deal({ title: "Second", valueCents: 100 }), stageId: lead.id });

    expect(first.status).toBe("open");
    expect(second.position).toBeGreaterThan(first.position);

    const board = await getPipelineBoard(a.organizationId);
    const leadColumn = board.stages.find((s) => s.id === lead.id);
    expect(leadColumn?.deals.map((d) => d.title)).toEqual(["First", "Second"]);
    expect(leadColumn?.totalCents).toBe(250000 + 100);
  });

  it("links a deal to a contact and shows the contact name on the board", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    const contact = await createContact(actor, {
      firstName: "Marie",
      lastName: "Curie",
      email: "",
      phone: "",
      company: "",
      source: "",
    });
    const [lead] = await listStages(a.organizationId);
    await createDeal(actor, { ...deal({ title: "With contact", contactId: contact.id }), stageId: lead.id });

    const board = await getPipelineBoard(a.organizationId);
    const card = board.stages.flatMap((s) => s.deals).find((d) => d.title === "With contact");
    expect(card?.contactName).toBe("Marie Curie");
  });

  it("moves a deal to another stage of the same pipeline and audits it", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    const stages = await listStages(a.organizationId);
    const created = await createDeal(actor, { ...deal({ title: "Mover" }), stageId: stages[0].id });

    await moveDeal(actor, created.id, stages[2].id);

    const moved = await getDeal(a.organizationId, created.id);
    expect(moved?.stageId).toBe(stages[2].id);

    const entries = await getDb().select().from(auditLog).where(eq(auditLog.entityId, created.id));
    expect(entries.map((e) => e.action)).toContain("deal.moved");
  });

  it("refuses to move a deal into a stage owned by another organization", async () => {
    const actorA = { organizationId: a.organizationId, userId: a.userId };
    const stagesA = await listStages(a.organizationId);
    const stagesB = await listStages(b.organizationId);
    const created = await createDeal(actorA, { ...deal({ title: "Isolated" }), stageId: stagesA[0].id });

    await expect(moveDeal(actorA, created.id, stagesB[1].id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(createDeal(actorA, { ...deal(), stageId: stagesB[0].id })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("does not expose another organization's deal", async () => {
    const actorA = { organizationId: a.organizationId, userId: a.userId };
    const [lead] = await listStages(a.organizationId);
    const created = await createDeal(actorA, { ...deal({ title: "Private" }), stageId: lead.id });

    await expect(getDeal(b.organizationId, created.id)).resolves.toBeNull();
    await expect(
      updateDeal({ organizationId: b.organizationId, userId: b.userId }, created.id, deal({ title: "Hijack" })),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("marks a deal won: it leaves the board and counts toward won totals", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    const [lead] = await listStages(a.organizationId);
    const before = await getWonTotals(a.organizationId);
    const created = await createDeal(actor, { ...deal({ title: "Closing", valueCents: 90000 }), stageId: lead.id });

    await setDealStatus(actor, created.id, "won");

    const row = await getDeal(a.organizationId, created.id);
    expect(row?.status).toBe("won");
    expect(row?.closedAt).toBeInstanceOf(Date);

    const board = await getPipelineBoard(a.organizationId);
    expect(board.stages.flatMap((s) => s.deals).map((d) => d.id)).not.toContain(created.id);

    const after = await getWonTotals(a.organizationId);
    expect(after.count).toBe(before.count + 1);
    expect(after.valueCents).toBe(before.valueCents + 90000);
  });

  it("prevents moving a closed deal until it is reopened", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    const stages = await listStages(a.organizationId);
    const created = await createDeal(actor, { ...deal({ title: "Lost one" }), stageId: stages[0].id });
    await setDealStatus(actor, created.id, "lost");

    await expect(moveDeal(actor, created.id, stages[1].id)).rejects.toBeInstanceOf(InvalidStateError);

    await setDealStatus(actor, created.id, "open");
    await expect(moveDeal(actor, created.id, stages[1].id)).resolves.toBeUndefined();
    const reopened = await getDeal(a.organizationId, created.id);
    expect(reopened?.status).toBe("open");
    expect(reopened?.closedAt).toBeNull();
  });

  it("soft-deletes a deal and removes it from the board", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    const [lead] = await listStages(a.organizationId);
    const created = await createDeal(actor, { ...deal({ title: "To delete" }), stageId: lead.id });

    await deleteDeal(actor, created.id);

    await expect(getDeal(a.organizationId, created.id)).resolves.toBeNull();
    const board = await getPipelineBoard(a.organizationId);
    expect(board.stages.flatMap((s) => s.deals).map((d) => d.title)).not.toContain("To delete");
  });

  it("records only changed fields when a deal is edited", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    const [lead] = await listStages(a.organizationId);
    const created = await createDeal(actor, { ...deal({ title: "Edit me", valueCents: 1000 }), stageId: lead.id });

    await updateDeal(actor, created.id, deal({ title: "Edit me", valueCents: 2000 }));

    const entries = await getDb().select().from(auditLog).where(eq(auditLog.entityId, created.id));
    const update = entries.find((e) => e.action === "deal.updated");
    expect(update?.diff).toEqual({ changedFields: ["valueCents"] });
  });

  it("keeps stage rows scoped to their pipeline", async () => {
    const rows = await getDb()
      .select({ pipelineId: pipelineStages.pipelineId })
      .from(pipelineStages)
      .where(eq(pipelineStages.organizationId, b.organizationId));
    const pipelineIds = new Set(rows.map((r) => r.pipelineId));
    expect(pipelineIds.size).toBe(1);
    const memberRows = await getDb().select().from(memberships).where(eq(memberships.userId, b.userId));
    expect(memberRows).toHaveLength(1);
  });
});

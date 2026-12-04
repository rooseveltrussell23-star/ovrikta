import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/server/db";
import { activities, auditLog, deals, organizations, pipelines, tasks, users } from "@/server/db/schema";
import { getAnalytics } from "@/server/services/analytics.service";
import { registerAccount } from "@/server/services/accounts.service";
import { logActivity } from "@/server/services/activities.service";
import { createContact } from "@/server/services/contacts.service";
import { createDeal, setDealStatus } from "@/server/services/deals.service";
import { listStages } from "@/server/services/pipeline.service";
import { createTask } from "@/server/services/tasks.service";

/**
 * Integration tests against the local dev database. Each run creates two
 * isolated organizations and removes them afterwards.
 */
describe("analytics (tenant-scoped)", () => {
  const suffix = randomUUID().slice(0, 8);
  let a: { userId: string; organizationId: string };
  let b: { userId: string; organizationId: string };
  let stageIds: string[];

  beforeAll(async () => {
    const first = await registerAccount({
      name: "Analytics A",
      email: `an-a-${suffix}@test.invalid`,
      password: "password-a-123",
      organizationName: "Analytics Org A",
    });
    const second = await registerAccount({
      name: "Analytics B",
      email: `an-b-${suffix}@test.invalid`,
      password: "password-b-123",
      organizationName: "Analytics Org B",
    });
    if (!first.ok || !second.ok) throw new Error("Failed to create test accounts");
    a = { userId: first.userId, organizationId: first.organizationId };
    b = { userId: second.userId, organizationId: second.organizationId };
    stageIds = (await listStages(a.organizationId)).map((s) => s.id);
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

  it("reports open pipeline, averages, and stage counts", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    await createDeal(actor, { title: "One", valueCents: 100000, contactId: null, expectedCloseOn: null, stageId: stageIds[0] });
    await createDeal(actor, { title: "Two", valueCents: 300000, contactId: null, expectedCloseOn: null, stageId: stageIds[1] });

    const report = await getAnalytics(a.organizationId);
    expect(report.openCount).toBe(2);
    expect(report.openValueCents).toBe(400000);
    expect(report.averageOpenValueCents).toBe(200000);
    const byName = Object.fromEntries(report.stages.map((s) => [s.name, s.count]));
    expect(byName.Lead).toBe(1);
    expect(byName.Qualified).toBe(1);
    expect(byName.Negotiation).toBe(0);
  });

  it("computes win rate from decided deals only", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    const won = await createDeal(actor, { title: "Won", valueCents: 50000, contactId: null, expectedCloseOn: null, stageId: stageIds[0] });
    const lost = await createDeal(actor, { title: "Lost", valueCents: 70000, contactId: null, expectedCloseOn: null, stageId: stageIds[0] });
    await setDealStatus(actor, won.id, "won");
    await setDealStatus(actor, lost.id, "lost");

    const report = await getAnalytics(a.organizationId);
    expect(report.wonCount).toBe(1);
    expect(report.lostCount).toBe(1);
    expect(report.winRate).toBeCloseTo(0.5);
    expect(report.wonValueCents).toBe(50000);
  });

  it("returns a null win rate when nothing has been decided", async () => {
    const report = await getAnalytics(b.organizationId);
    expect(report.winRate).toBeNull();
    expect(report.openCount).toBe(0);
    expect(report.averageOpenValueCents).toBe(0);
  });

  it("buckets activity into 14 days with zeros filled in", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    const contact = await createContact(actor, { firstName: "Daily", lastName: "", email: "", phone: "", company: "", source: "" });
    await logActivity(actor, { kind: "contact", id: contact.id }, { type: "call", body: "first" });
    await logActivity(actor, { kind: "contact", id: contact.id }, { type: "note", body: "second" });

    const report = await getAnalytics(a.organizationId);
    expect(report.activityByDay).toHaveLength(14);
    expect(report.activityByDay[13].count).toBe(2);
    expect(report.activityByDay.slice(0, 13).every((d) => d.count >= 0)).toBe(true);
  });

  it("counts open, overdue, and recently completed tasks", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    await createTask(actor, { title: "Overdue one", dueOn: "2000-01-01", contactId: null, dealId: null });
    await createTask(actor, { title: "Undated", dueOn: null, contactId: null, dealId: null });

    const report = await getAnalytics(a.organizationId);
    expect(report.tasks.open).toBeGreaterThanOrEqual(2);
    expect(report.tasks.overdue).toBeGreaterThanOrEqual(1);
  });

  it("keeps another organization's numbers out of the report", async () => {
    const report = await getAnalytics(b.organizationId);
    expect(report.tasks.open).toBe(0);
    expect(report.activityByDay.reduce((sum, d) => sum + d.count, 0)).toBe(0);
    expect(report.stages.every((s) => s.count === 0)).toBe(true);
  });

  it("has one pipeline per organization in these tests", async () => {
    const rows = await getDb().select({ id: pipelines.id }).from(pipelines).where(eq(pipelines.organizationId, a.organizationId));
    expect(rows).toHaveLength(1);
  });
});

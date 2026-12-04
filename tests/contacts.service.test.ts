import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/server/db";
import { auditLog, contacts, memberships, organizations, users } from "@/server/db/schema";
import { registerAccount } from "@/server/services/accounts.service";
import {
  createContact,
  deleteContact,
  getContact,
  listContacts,
  NotFoundError,
  updateContact,
} from "@/server/services/contacts.service";

/**
 * Integration tests against the local dev database (DATABASE_URL in .env.local).
 * Each run creates two isolated organizations and removes them afterwards.
 */
const input = (overrides: Partial<Parameters<typeof createContact>[1]> = {}) => ({
  firstName: "Grace",
  lastName: "Hopper",
  email: "grace@navy.test",
  phone: "",
  company: "US Navy",
  source: "referral",
  ...overrides,
});

describe("contacts service (tenant-scoped)", () => {
  const suffix = randomUUID().slice(0, 8);
  let orgA: { userId: string; organizationId: string };
  let orgB: { userId: string; organizationId: string };

  beforeAll(async () => {
    const a = await registerAccount({
      name: "Owner A",
      email: `owner-a-${suffix}@test.invalid`,
      password: "password-a-123",
      organizationName: "Org A",
    });
    const b = await registerAccount({
      name: "Owner B",
      email: `owner-b-${suffix}@test.invalid`,
      password: "password-b-123",
      organizationName: "Org B",
    });
    if (!a.ok || !b.ok) throw new Error("Failed to create test accounts");
    orgA = { userId: a.userId, organizationId: a.organizationId };
    orgB = { userId: b.userId, organizationId: b.organizationId };
  });

  afterAll(async () => {
    const db = getDb();
    await db.delete(auditLog).where(eq(auditLog.organizationId, orgA.organizationId));
    await db.delete(auditLog).where(eq(auditLog.organizationId, orgB.organizationId));
    await db.delete(organizations).where(eq(organizations.id, orgA.organizationId));
    await db.delete(organizations).where(eq(organizations.id, orgB.organizationId));
    await db.delete(users).where(eq(users.id, orgA.userId));
    await db.delete(users).where(eq(users.id, orgB.userId));
    await db.delete(memberships).where(eq(memberships.userId, orgA.userId));
  });

  it("creates a contact and writes an audit entry", async () => {
    const actor = { organizationId: orgA.organizationId, userId: orgA.userId };
    const row = await createContact(actor, input());
    expect(row.organizationId).toBe(orgA.organizationId);
    expect(row.email).toBe("grace@navy.test");
    expect(row.phone).toBeNull();

    const audits = await getDb()
      .select()
      .from(auditLog)
      .where(eq(auditLog.entityId, row.id));
    expect(audits.map((a) => a.action)).toContain("contact.created");
  });

  it("searches by name and company within the organization only", async () => {
    const actor = { organizationId: orgA.organizationId, userId: orgA.userId };
    await createContact(actor, input({ firstName: "Alan", lastName: "Turing", email: "alan@bletchley.test", company: "Bletchley" }));

    const byName = await listContacts(orgA.organizationId, { query: "turing" });
    expect(byName.rows.map((r) => r.firstName)).toEqual(["Alan"]);

    const byCompany = await listContacts(orgA.organizationId, { query: "navy" });
    expect(byCompany.total).toBeGreaterThanOrEqual(1);

    const crossTenant = await listContacts(orgB.organizationId, { query: "turing" });
    expect(crossTenant.total).toBe(0);
  });

  it("treats LIKE wildcards in search as literal text", async () => {
    const result = await listContacts(orgA.organizationId, { query: "%" });
    expect(result.total).toBe(0);
  });

  it("does not return another organization's contact by id", async () => {
    const actor = { organizationId: orgA.organizationId, userId: orgA.userId };
    const row = await createContact(actor, input({ firstName: "Private", email: "private@a.test" }));

    await expect(getContact(orgB.organizationId, row.id)).resolves.toBeNull();
    await expect(getContact(orgA.organizationId, row.id)).resolves.not.toBeNull();
  });

  it("rejects malformed ids without querying", async () => {
    await expect(getContact(orgA.organizationId, "not-a-uuid")).resolves.toBeNull();
  });

  it("updates only the owning organization's contact and records changed fields", async () => {
    const actor = { organizationId: orgA.organizationId, userId: orgA.userId };
    const row = await createContact(actor, input({ firstName: "Edit", email: "edit@a.test" }));

    const updated = await updateContact(actor, row.id, input({ firstName: "Edited", email: "edit@a.test" }));
    expect(updated.firstName).toBe("Edited");

    const audits = await getDb().select().from(auditLog).where(eq(auditLog.entityId, row.id));
    const updateEntry = audits.find((a) => a.action === "contact.updated");
    expect(updateEntry?.diff).toEqual({ changedFields: ["firstName"] });

    await expect(updateContact(orgB, row.id, input())).rejects.toBeInstanceOf(NotFoundError);
  });

  it("soft-deletes a contact: hidden from lists but the row is kept", async () => {
    const actor = { organizationId: orgA.organizationId, userId: orgA.userId };
    const row = await createContact(actor, input({ firstName: "Gone", email: "gone@a.test" }));

    await deleteContact(actor, row.id);

    await expect(getContact(orgA.organizationId, row.id)).resolves.toBeNull();
    const [stillThere] = await getDb().select().from(contacts).where(eq(contacts.id, row.id));
    expect(stillThere?.deletedAt).toBeInstanceOf(Date);
  });
});

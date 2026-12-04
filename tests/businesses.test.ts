import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/server/db";
import { auditLog, memberships, organizations, pipelines, sessions, users } from "@/server/db/schema";
import { hashToken } from "@/server/auth/tokens";
import { registerAccount } from "@/server/services/accounts.service";
import { BusinessError, createBusiness, listBusinesses, switchBusiness } from "@/server/services/businesses.service";
import { NotFoundError } from "@/server/errors";

/**
 * Integration tests against the local dev database. Each run creates
 * isolated accounts and businesses and removes them afterwards.
 */
describe("multiple businesses per user", () => {
  const suffix = randomUUID().slice(0, 8);
  const token = `test-session-${suffix}`;
  let userA: { userId: string; organizationId: string };
  let userB: { userId: string; organizationId: string };
  const createdOrgs: string[] = [];

  beforeAll(async () => {
    const a = await registerAccount({
      name: "Multi A",
      email: `multi-a-${suffix}@test.invalid`,
      password: "password-a-123",
      organizationName: "Multi Org A",
    });
    const b = await registerAccount({
      name: "Multi B",
      email: `multi-b-${suffix}@test.invalid`,
      password: "password-b-123",
      organizationName: "Multi Org B",
    });
    if (!a.ok || !b.ok) throw new Error("Failed to create test accounts");
    userA = { userId: a.userId, organizationId: a.organizationId };
    userB = { userId: b.userId, organizationId: b.organizationId };
    createdOrgs.push(a.organizationId, b.organizationId);

    await getDb().insert(sessions).values({
      userId: userA.userId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });
  });

  afterAll(async () => {
    const db = getDb();
    await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
    for (const orgId of createdOrgs) {
      await db.delete(auditLog).where(eq(auditLog.organizationId, orgId));
      await db.delete(pipelines).where(eq(pipelines.organizationId, orgId));
      await db.delete(organizations).where(eq(organizations.id, orgId));
    }
    for (const id of [userA.userId, userB.userId]) await db.delete(users).where(eq(users.id, id));
    await db.delete(memberships).where(eq(memberships.userId, userA.userId));
  });

  it("creates a second business owned by the user and lists both", async () => {
    const created = await createBusiness(userA.userId, hashToken(token), "Second Location Ltd");
    createdOrgs.push(created.id);

    const list = await listBusinesses(userA.userId);
    expect(list.map((b) => b.name)).toEqual(["Multi Org A", "Second Location Ltd"]);
    expect(list.find((b) => b.id === created.id)?.role).toBe("owner");
  });

  it("switches the session to another business the user belongs to", async () => {
    const list = await listBusinesses(userA.userId);
    const second = list.find((b) => b.name === "Second Location Ltd")!;
    await switchBusiness(userA.userId, hashToken(token), second.id);

    const [row] = await getDb().select().from(sessions).where(eq(sessions.tokenHash, hashToken(token)));
    expect(row.activeOrganizationId).toBe(second.id);
  });

  it("refuses to switch into a business the user is not part of", async () => {
    await expect(switchBusiness(userA.userId, hashToken(token), userB.organizationId)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("rejects a business name that is too short", async () => {
    await expect(createBusiness(userA.userId, hashToken(token), " x ")).rejects.toBeInstanceOf(BusinessError);
  });
});

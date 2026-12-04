import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hasRole, invitableRoles, ForbiddenError, requireRole } from "@/server/auth/permissions";
import { getDb } from "@/server/db";
import { auditLog, invitations, memberships, organizations, users } from "@/server/db/schema";
import { NotFoundError } from "@/server/errors";
import { registerAccount, registerWithInvitation } from "@/server/services/accounts.service";
import {
  acceptInvitation,
  changeMemberRole,
  createInvitation,
  findInvitation,
  InvitationError,
  listMembers,
  listPendingInvitations,
  removeMember,
  revokeInvitation,
} from "@/server/services/team.service";

describe("role rules", () => {
  it("orders roles from member up to owner", () => {
    expect(hasRole({ role: "owner" }, "admin")).toBe(true);
    expect(hasRole({ role: "admin" }, "owner")).toBe(false);
    expect(hasRole({ role: "member" }, "admin")).toBe(false);
    expect(hasRole({ role: "member" }, "member")).toBe(true);
  });

  it("limits what each role may invite", () => {
    expect(invitableRoles({ role: "owner" })).toEqual(["admin", "member"]);
    expect(invitableRoles({ role: "admin" })).toEqual(["member"]);
    expect(invitableRoles({ role: "member" })).toEqual(["member"]);
  });

  it("requireRole throws ForbiddenError below the minimum", () => {
    expect(() => requireRole({ role: "member" }, "admin")).toThrow(ForbiddenError);
    expect(() => requireRole({ role: "admin" }, "admin")).not.toThrow();
  });
});

/**
 * Integration tests against the local dev database. Each run creates two
 * isolated organizations with an owner, an admin and a member, then removes them.
 */
describe("team and invitations (tenant-scoped)", () => {
  const suffix = randomUUID().slice(0, 8);
  let owner: { userId: string; organizationId: string };
  let other: { userId: string; organizationId: string };
  let adminId: string;
  let memberId: string;
  const createdUserIds: string[] = [];

  async function invite(email: string, role: "admin" | "member") {
    const { token } = await createInvitation(
      { organizationId: owner.organizationId, userId: owner.userId, role: "owner" },
      { email, role },
    );
    return token;
  }

  beforeAll(async () => {
    const first = await registerAccount({
      name: "Team Owner",
      email: `team-owner-${suffix}@test.invalid`,
      password: "password-owner-123",
      organizationName: "Team Org",
    });
    const second = await registerAccount({
      name: "Other Owner",
      email: `team-other-${suffix}@test.invalid`,
      password: "password-other-123",
      organizationName: "Other Org",
    });
    if (!first.ok || !second.ok) throw new Error("Failed to create test accounts");
    owner = { userId: first.userId, organizationId: first.organizationId };
    other = { userId: second.userId, organizationId: second.organizationId };

    const adminEmail = `team-admin-${suffix}@test.invalid`;
    const adminToken = await invite(adminEmail, "admin");
    const adminResult = await registerWithInvitation({
      name: "Team Admin",
      email: adminEmail,
      password: "password-admin-123",
      token: adminToken,
    });
    if (!adminResult.ok) throw new Error(adminResult.error);
    adminId = adminResult.userId;
    createdUserIds.push(adminId);

    const memberEmail = `team-member-${suffix}@test.invalid`;
    const memberToken = await invite(memberEmail, "member");
    const memberResult = await registerWithInvitation({
      name: "Team Member",
      email: memberEmail,
      password: "password-member-123",
      token: memberToken,
    });
    if (!memberResult.ok) throw new Error(memberResult.error);
    memberId = memberResult.userId;
    createdUserIds.push(memberId);
  });

  afterAll(async () => {
    const db = getDb();
    for (const org of [owner, other]) {
      await db.delete(auditLog).where(eq(auditLog.organizationId, org.organizationId));
      await db.delete(invitations).where(eq(invitations.organizationId, org.organizationId));
      await db.delete(organizations).where(eq(organizations.id, org.organizationId));
      await db.delete(users).where(eq(users.id, org.userId));
    }
    for (const id of createdUserIds) await db.delete(users).where(eq(users.id, id));
    await db.delete(memberships).where(eq(memberships.userId, adminId));
  });

  it("joins invited users with the invited role and no new organization", async () => {
    const members = await listMembers(owner.organizationId);
    const byId = new Map(members.map((m) => [m.userId, m.role]));
    expect(byId.get(owner.userId)).toBe("owner");
    expect(byId.get(adminId)).toBe("admin");
    expect(byId.get(memberId)).toBe("member");
    expect(members).toHaveLength(3);
  });

  it("refuses an invitation accepted with a different email", async () => {
    const token = await invite(`someone-${suffix}@test.invalid`, "member");
    const stranger = await registerAccount({
      name: "Stranger",
      email: `stranger-${suffix}@test.invalid`,
      password: "password-stranger-123",
      organizationName: "Stranger Org",
    });
    if (!stranger.ok) throw new Error("setup failed");
    createdUserIds.push(stranger.userId);
    await expect(acceptInvitation(stranger.userId, `stranger-${suffix}@test.invalid`, token)).rejects.toBeInstanceOf(
      InvitationError,
    );
    await db().delete(organizations).where(eq(organizations.id, stranger.organizationId));
  });

  it("does not accept the same invitation twice", async () => {
    const email = `twice-${suffix}@test.invalid`;
    const token = await invite(email, "member");
    const result = await registerWithInvitation({ name: "Twice", email, password: "password-twice-123", token });
    if (!result.ok) throw new Error(result.error);
    createdUserIds.push(result.userId);

    expect(await findInvitation(token)).toBeNull();
    await expect(acceptInvitation(result.userId, email, token)).rejects.toBeInstanceOf(InvitationError);
  });

  it("treats revoked invitations as unusable and lists only pending ones", async () => {
    const token = await invite(`revoke-${suffix}@test.invalid`, "member");
    const pending = await listPendingInvitations(owner.organizationId);
    const target = pending.find((p) => p.email === `revoke-${suffix}@test.invalid`);
    expect(target).toBeDefined();

    await revokeInvitation({ organizationId: owner.organizationId, userId: owner.userId }, target!.id);
    expect(await findInvitation(token)).toBeNull();
    const after = await listPendingInvitations(owner.organizationId);
    expect(after.map((p) => p.id)).not.toContain(target!.id);
  });

  it("lets an admin invite members but not admins", async () => {
    await expect(
      createInvitation(
        { organizationId: owner.organizationId, userId: adminId, role: "admin" },
        { email: `nope-${suffix}@test.invalid`, role: "admin" },
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);

    await expect(
      createInvitation(
        { organizationId: owner.organizationId, userId: adminId, role: "admin" },
        { email: `ok-${suffix}@test.invalid`, role: "member" },
      ),
    ).resolves.toHaveProperty("token");
  });

  it("stops members from removing anyone", async () => {
    await expect(
      removeMember({ organizationId: owner.organizationId, userId: memberId, role: "member" }, adminId),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("stops admins from removing other admins or owners", async () => {
    await expect(
      removeMember({ organizationId: owner.organizationId, userId: adminId, role: "admin" }, owner.userId),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("only owners change roles, and nobody changes their own", async () => {
    await expect(
      changeMemberRole({ organizationId: owner.organizationId, userId: adminId, role: "admin" }, memberId, "admin"),
    ).rejects.toBeInstanceOf(ForbiddenError);

    await expect(
      changeMemberRole({ organizationId: owner.organizationId, userId: owner.userId, role: "owner" }, owner.userId, "member"),
    ).rejects.toBeInstanceOf(InvitationError);
  });

  it("lets an owner promote a member and then remove an admin", async () => {
    const actor = { organizationId: owner.organizationId, userId: owner.userId, role: "owner" as const };
    await changeMemberRole(actor, memberId, "admin");
    let members = await listMembers(owner.organizationId);
    expect(members.find((m) => m.userId === memberId)?.role).toBe("admin");

    await changeMemberRole(actor, memberId, "member");
    await removeMember(actor, adminId);
    members = await listMembers(owner.organizationId);
    expect(members.map((m) => m.userId)).not.toContain(adminId);
  });

  it("never removes an owner", async () => {
    const actor = { organizationId: owner.organizationId, userId: other.userId, role: "owner" as const };
    await expect(removeMember(actor, owner.userId)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("does not let another organization revoke or read this organization's invitations", async () => {
    const token = await invite(`isolated-${suffix}@test.invalid`, "member");
    const pending = await listPendingInvitations(owner.organizationId);
    const id = pending.find((p) => p.email === `isolated-${suffix}@test.invalid`)!.id;

    await expect(
      revokeInvitation({ organizationId: other.organizationId, userId: other.userId }, id),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(listPendingInvitations(other.organizationId)).resolves.toEqual([]);
    expect(await findInvitation(token)).not.toBeNull();
  });
});

function db() {
  return getDb();
}

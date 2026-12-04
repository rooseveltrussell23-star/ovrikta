import { and, asc, count, eq, gt, isNull } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { writeAudit } from "@/server/audit/audit";
import { ForbiddenError, invitableRoles, type Role } from "@/server/auth/permissions";
import { hashToken } from "@/server/auth/tokens";
import { getDb } from "@/server/db";
import { NotFoundError } from "@/server/errors";
import { invitations, memberships, organizations, users } from "@/server/db/schema";

export type Member = { userId: string; name: string; email: string; role: Role; joinedAt: Date };
export type Invitation = {
  id: string;
  email: string;
  role: Role;
  expiresAt: Date;
};

export class InvitationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvitationError";
  }
}

const INVITE_DAYS = 7;

export async function listMembers(organizationId: string): Promise<Member[]> {
  const rows = await getDb()
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      role: memberships.role,
      joinedAt: memberships.createdAt,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.organizationId, organizationId))
    .orderBy(asc(memberships.createdAt));
  return rows;
}

export async function listPendingInvitations(organizationId: string): Promise<Invitation[]> {
  const rows = await getDb()
    .select({ id: invitations.id, email: invitations.email, role: invitations.role, expiresAt: invitations.expiresAt })
    .from(invitations)
    .where(
      and(
        eq(invitations.organizationId, organizationId),
        isNull(invitations.acceptedAt),
        isNull(invitations.revokedAt),
        gt(invitations.expiresAt, new Date()),
      ),
    )
    .orderBy(asc(invitations.createdAt));
  return rows;
}

/** Creates an invitation and returns the raw token once. Only its hash is stored. */
export async function createInvitation(
  actor: { organizationId: string; userId: string; role: Role },
  input: { email: string; role: Role },
): Promise<{ token: string }> {
  if (!invitableRoles(actor).includes(input.role)) {
    throw new ForbiddenError("You cannot invite someone with that role.");
  }

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000);

  await getDb().transaction(async (tx) => {
    const [row] = await tx
      .insert(invitations)
      .values({
        organizationId: actor.organizationId,
        email: input.email,
        role: input.role,
        tokenHash: hashToken(token),
        invitedById: actor.userId,
        expiresAt,
      })
      .returning({ id: invitations.id });

    await writeAudit(tx, {
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "invitation.created",
      entity: "invitation",
      entityId: row.id,
      diff: { role: input.role },
    });
  });
  return { token };
}

export async function revokeInvitation(
  actor: { organizationId: string; userId: string },
  id: string,
): Promise<void> {
  await getDb().transaction(async (tx) => {
    const [row] = await tx
      .update(invitations)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(invitations.id, id),
          eq(invitations.organizationId, actor.organizationId),
          isNull(invitations.acceptedAt),
          isNull(invitations.revokedAt),
        ),
      )
      .returning({ id: invitations.id });
    if (!row) throw new NotFoundError("Invitation not found");

    await writeAudit(tx, {
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "invitation.revoked",
      entity: "invitation",
      entityId: id,
    });
  });
}

/** Looks up a usable invitation by its raw token, or returns null. */
export async function findInvitation(token: string) {
  const [row] = await getDb()
    .select({
      id: invitations.id,
      organizationId: invitations.organizationId,
      organizationName: organizations.name,
      email: invitations.email,
      role: invitations.role,
      expiresAt: invitations.expiresAt,
      acceptedAt: invitations.acceptedAt,
      revokedAt: invitations.revokedAt,
    })
    .from(invitations)
    .innerJoin(organizations, eq(organizations.id, invitations.organizationId))
    .where(eq(invitations.tokenHash, hashToken(token)))
    .limit(1);

  if (!row || row.acceptedAt || row.revokedAt || row.expiresAt <= new Date()) return null;
  return row;
}

/**
 * Adds the user to the invited organization. The signed-in or newly created
 * account's email must match the invitation, so a forwarded link is useless.
 */
export async function acceptInvitation(userId: string, email: string, token: string): Promise<string> {
  const invite = await findInvitation(token);
  if (!invite) throw new InvitationError("This invitation is invalid or has expired.");
  if (invite.email !== email.toLowerCase()) {
    throw new InvitationError("This invitation was sent to a different email address.");
  }

  await getDb().transaction(async (tx) => {
    const [existing] = await tx
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(and(eq(memberships.userId, userId), eq(memberships.organizationId, invite.organizationId)))
      .limit(1);

    if (!existing) {
      await tx.insert(memberships).values({ userId, organizationId: invite.organizationId, role: invite.role });
    }
    await tx.update(invitations).set({ acceptedAt: new Date() }).where(eq(invitations.id, invite.id));
    await writeAudit(tx, {
      organizationId: invite.organizationId,
      actorId: userId,
      action: "invitation.accepted",
      entity: "invitation",
      entityId: invite.id,
      diff: { role: invite.role },
    });
  });
  return invite.organizationId;
}

/** Counts owners so the last one can never be demoted or removed. */
async function ownerCount(tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0], orgId: string) {
  const [row] = await tx
    .select({ total: count() })
    .from(memberships)
    .where(and(eq(memberships.organizationId, orgId), eq(memberships.role, "owner")));
  return Number(row?.total ?? 0);
}

async function getMembership(tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0], orgId: string, userId: string) {
  const [row] = await tx
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.organizationId, orgId), eq(memberships.userId, userId)))
    .limit(1);
  return row ?? null;
}

export async function changeMemberRole(
  actor: { organizationId: string; userId: string; role: Role },
  targetUserId: string,
  role: Role,
): Promise<void> {
  if (actor.role !== "owner") throw new ForbiddenError("Only owners can change roles.");
  if (targetUserId === actor.userId) throw new InvitationError("You cannot change your own role.");

  await getDb().transaction(async (tx) => {
    const target = await getMembership(tx, actor.organizationId, targetUserId);
    if (!target) throw new NotFoundError("Member not found");
    if (target.role === role) return;

    if (target.role === "owner" && (await ownerCount(tx, actor.organizationId)) <= 1) {
      throw new InvitationError("An organization must keep at least one owner.");
    }

    await tx
      .update(memberships)
      .set({ role })
      .where(and(eq(memberships.organizationId, actor.organizationId), eq(memberships.userId, targetUserId)));

    await writeAudit(tx, {
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "member.role_changed",
      entity: "membership",
      entityId: targetUserId,
      diff: { from: target.role, to: role },
    });
  });
}

/** Admins remove members; owners can also remove admins. Nobody removes an owner or themselves. */
export async function removeMember(
  actor: { organizationId: string; userId: string; role: Role },
  targetUserId: string,
): Promise<void> {
  if (actor.role === "member") throw new ForbiddenError("Only admins can remove members.");
  if (targetUserId === actor.userId) throw new InvitationError("Use another owner or admin to remove you.");

  await getDb().transaction(async (tx) => {
    const target = await getMembership(tx, actor.organizationId, targetUserId);
    if (!target) throw new NotFoundError("Member not found");

    if (target.role === "owner") throw new ForbiddenError("Owners cannot be removed.");
    if (target.role === "admin" && actor.role !== "owner") {
      throw new ForbiddenError("Only owners can remove admins.");
    }

    await tx
      .delete(memberships)
      .where(and(eq(memberships.organizationId, actor.organizationId), eq(memberships.userId, targetUserId)));

    await writeAudit(tx, {
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "member.removed",
      entity: "membership",
      entityId: targetUserId,
      diff: { role: target.role },
    });
  });
}

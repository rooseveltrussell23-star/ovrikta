import type { SessionContext } from "./session";

export type Role = "owner" | "admin" | "member";

const RANK: Record<Role, number> = { member: 1, admin: 2, owner: 3 };

/**
 * Role model:
 * - member: works with contacts, deals, tasks, activity and messages.
 * - admin: also manages automations and invites or removes members.
 * - owner: also changes roles and removes admins.
 */
export function hasRole(ctx: Pick<SessionContext, "role">, minimum: Role): boolean {
  return RANK[ctx.role] >= RANK[minimum];
}

/** Throws unless the signed-in user holds at least the given role. */
export class ForbiddenError extends Error {
  constructor(message = "You do not have permission to do that.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export function requireRole(ctx: Pick<SessionContext, "role">, minimum: Role): void {
  if (!hasRole(ctx, minimum)) throw new ForbiddenError();
}

/** Roles an admin may hand out. Owners are created by ownership, not invitation. */
export function invitableRoles(ctx: Pick<SessionContext, "role">): Role[] {
  return ctx.role === "owner" ? ["admin", "member"] : ["member"];
}

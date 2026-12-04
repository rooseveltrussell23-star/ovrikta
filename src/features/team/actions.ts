"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ForbiddenError, requireRole, type Role } from "@/server/auth/permissions";
import { requireSession } from "@/server/auth/session";
import { NotFoundError } from "@/server/errors";
import {
  changeMemberRole,
  createInvitation,
  InvitationError,
  removeMember,
  revokeInvitation,
} from "@/server/services/team.service";

export type ActionResult = { error?: string } | undefined;
export type InviteState =
  | { error?: string; token?: string; email?: string; fieldErrors?: Partial<Record<"email" | "role", string>> }
  | undefined;

const ROLES = ["admin", "member"] as const;
const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, "Enter an email address").pipe(z.email("Enter a valid email address")),
  role: z.enum(ROLES, { message: "Choose a role" }),
});

function fail(err: unknown): ActionResult {
  if (err instanceof NotFoundError || err instanceof InvitationError || err instanceof ForbiddenError) {
    return { error: err.message };
  }
  throw err;
}

function revalidateTeam() {
  revalidatePath("/team");
}

export async function inviteMemberAction(_prev: InviteState, formData: FormData): Promise<InviteState> {
  const ctx = await requireSession();
  try {
    requireRole(ctx, "admin");
  } catch (err) {
    return fail(err) ?? undefined;
  }

  const parsed = inviteSchema.safeParse({
    email: String(formData.get("email") ?? ""),
    role: String(formData.get("role") ?? ""),
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { error: "Please fix the highlighted fields.", fieldErrors };
  }

  try {
    const { token } = await createInvitation(
      { organizationId: ctx.organizationId, userId: ctx.userId, role: ctx.role as Role },
      { email: parsed.data.email, role: parsed.data.role },
    );
    revalidateTeam();
    return { token, email: parsed.data.email };
  } catch (err) {
    return fail(err) ?? undefined;
  }
}

export async function revokeInvitationAction(id: string): Promise<ActionResult> {
  const ctx = await requireSession();
  if (!z.uuid().safeParse(id).success) return { error: "Invitation not found" };
  try {
    requireRole(ctx, "admin");
    await revokeInvitation({ organizationId: ctx.organizationId, userId: ctx.userId }, id);
  } catch (err) {
    return fail(err);
  }
  revalidateTeam();
  return undefined;
}

export async function changeMemberRoleAction(userId: string, role: Role): Promise<ActionResult> {
  const ctx = await requireSession();
  if (!z.uuid().safeParse(userId).success || !["owner", "admin", "member"].includes(role)) {
    return { error: "Choose a valid member and role" };
  }
  try {
    await changeMemberRole({ organizationId: ctx.organizationId, userId: ctx.userId, role: ctx.role }, userId, role);
  } catch (err) {
    return fail(err);
  }
  revalidateTeam();
  return undefined;
}

export async function removeMemberAction(userId: string): Promise<ActionResult> {
  const ctx = await requireSession();
  if (!z.uuid().safeParse(userId).success) return { error: "Member not found" };
  try {
    await removeMember({ organizationId: ctx.organizationId, userId: ctx.userId, role: ctx.role }, userId);
  } catch (err) {
    return fail(err);
  }
  revalidateTeam();
  return undefined;
}

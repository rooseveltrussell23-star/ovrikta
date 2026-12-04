import { Reveal } from "@/components/motion/reveal";
import { changeMemberRoleAction, inviteMemberAction, removeMemberAction, revokeInvitationAction } from "@/features/team/actions";

import { InviteForm } from "@/features/team/invite-form";
import { MemberRow } from "@/features/team/member-row";
import { RevokeButton } from "@/features/team/revoke-button";
import { hasRole, invitableRoles, type Role } from "@/server/auth/permissions";
import { requireSession } from "@/server/auth/session";
import { listMembers, listPendingInvitations } from "@/server/services/team.service";

// Authenticated, per-request data: render the whole route before responding.
export const instant = false;

export default async function TeamPage() {
  const ctx = await requireSession();
  const [members, pending] = await Promise.all([
    listMembers(ctx.organizationId),
    listPendingInvitations(ctx.organizationId),
  ]);
  const isAdmin = hasRole(ctx, "admin");
  const isOwner = ctx.role === "owner";

  return (
    <div className="space-y-6">
      <Reveal>
        <h1 className="text-3xl font-semibold tracking-tight">Team</h1>
        <p className="mt-1 text-sm text-muted">
          {members.length} {members.length === 1 ? "member" : "members"} in {ctx.organizationName}
        </p>
      </Reveal>

      {isAdmin ? (
        <Reveal delay={0.05}>
          <section aria-label="Invite a teammate" className="rounded-2xl border border-border bg-surface p-6">
            <h2 className="mb-4 text-lg font-semibold">Invite a teammate</h2>
            <InviteForm action={inviteMemberAction} roles={invitableRoles(ctx)} />
          </section>
        </Reveal>
      ) : null}

      <Reveal delay={0.1}>
        <section aria-label="Members" className="rounded-2xl border border-border bg-surface p-6">
          <h2 className="text-lg font-semibold">Members</h2>
          <ul className="mt-2 divide-y divide-border">
            {members.map((m) => {
              const isSelf = m.userId === ctx.userId;
              const targetIsOwner = m.role === "owner";
              const canChangeRole = isOwner && !isSelf;
              const canRemove = isAdmin && !isSelf && !targetIsOwner && (isOwner || m.role === "member");
              return (
                <MemberRow
                  key={m.userId}
                  userId={m.userId}
                  name={m.name}
                  email={m.email}
                  role={m.role as Role}
                  joinedAt={m.joinedAt.toLocaleDateString()}
                  canChangeRole={canChangeRole}
                  canRemove={canRemove}
                  onChangeRole={changeMemberRoleAction}
                  onRemove={removeMemberAction}
                />
              );
            })}
          </ul>
        </section>
      </Reveal>

      {isAdmin ? (
        <Reveal delay={0.15}>
          <section aria-label="Pending invitations" className="rounded-2xl border border-border bg-surface p-6">
            <h2 className="text-lg font-semibold">Pending invitations</h2>
            {pending.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No pending invitations.</p>
            ) : (
              <ul className="mt-2 divide-y divide-border">
                {pending.map((invite) => (
                  <li key={invite.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <span className="min-w-0 truncate">
                      {invite.email} <span className="text-muted">· {invite.role}</span>
                    </span>
                    <RevokeButton id={invite.id} onRevoke={revokeInvitationAction} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </Reveal>
      ) : null}
    </div>
  );
}

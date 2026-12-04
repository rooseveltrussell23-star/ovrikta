import Link from "next/link";
import { Reveal } from "@/components/motion/reveal";
import { AuthForm } from "@/features/auth/auth-form";
import { acceptInviteAction, signInAction, signUpAction } from "@/features/auth/actions";
import { Button } from "@/components/ui/button";
import { getSessionContext } from "@/server/auth/session";
import { findInvitation } from "@/server/services/team.service";

// Per-request: the invitation and the visitor's session both change over time.
export const instant = false;

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await findInvitation(token);

  return (
    <main className="ambient-glow flex min-h-dvh flex-1 items-center justify-center px-4 py-12">
      <Reveal className="w-full max-w-md">
        <div className="rounded-2xl border border-border bg-surface/80 p-8 shadow-2xl shadow-black/40 backdrop-blur">
          <p className="text-gradient text-sm font-semibold tracking-[0.3em]">OVRIKTA</p>

          {!invite ? (
            <>
              <h1 className="mt-3 text-2xl font-semibold tracking-tight">Invitation not valid</h1>
              <p className="mt-2 text-sm text-muted">
                This link is invalid, has been revoked, or has expired. Ask the person who invited you for a new one.
              </p>
              <Link href="/login" className="mt-6 inline-block text-sm font-medium text-accent-2 hover:underline">
                Go to sign in
              </Link>
            </>
          ) : (
            <InviteBody token={token} invite={invite} />
          )}
        </div>
      </Reveal>
    </main>
  );
}

async function InviteBody({
  token,
  invite,
}: {
  token: string;
  invite: { organizationName: string; email: string; role: string };
}) {
  const session = await getSessionContext();

  if (session) {
    if (session.email !== invite.email) {
      return (
        <>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight">Wrong account</h1>
          <p className="mt-2 text-sm text-muted">
            This invitation was sent to {invite.email}. Sign out and sign in with that account to join{" "}
            {invite.organizationName}.
          </p>
        </>
      );
    }
    return (
      <>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight">Join {invite.organizationName}</h1>
        <p className="mt-2 text-sm text-muted">You will join as {invite.role}.</p>
        <form
          action={async () => {
            "use server";
            await acceptInviteAction(token);
          }}
          className="mt-6"
        >
          <Button type="submit" className="w-full">
            Accept invitation
          </Button>
        </form>
      </>
    );
  }

  return (
    <>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight">Join {invite.organizationName}</h1>
      <p className="mt-2 text-sm text-muted">
        Create an account or sign in as {invite.email} to accept this invitation.
      </p>
      <div className="mt-8 space-y-8">
        <AuthForm action={signUpAction} mode="signup" invite={{ token, email: invite.email }} />
        <div className="border-t border-border pt-8">
          <p className="mb-4 text-sm font-medium">Already have an account?</p>
          <AuthForm action={signInAction} mode="login" invite={{ token, email: invite.email }} />
        </div>
      </div>
    </>
  );
}

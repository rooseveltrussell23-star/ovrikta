"use server";

import { redirect } from "next/navigation";
import { requireSession, createSession, destroySession } from "@/server/auth/session";
import { acceptInvitation, InvitationError } from "@/server/services/team.service";
import { authenticateUser, registerAccount, registerWithInvitation } from "@/server/services/accounts.service";
import { clearFailures, isLocked, recordFailure } from "@/server/auth/throttle";
import { signInSchema, signUpSchema } from "./schemas";

export type AuthState = { error?: string } | undefined;

function fields(formData: FormData): Record<string, string> {
  return Object.fromEntries(
    Array.from(formData.entries()).map(([key, value]) => [key, typeof value === "string" ? value : ""]),
  );
}

export async function signUpAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const raw = fields(formData);
  const parsed = signUpSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form and try again." };

  const token = raw.invite;
  if (token) {
    const result = await registerWithInvitation({ ...parsed.data, token });
    if (!result.ok) return { error: result.error };
    await createSession(result.userId);
    redirect("/dashboard");
  }

  if (parsed.data.organizationName.length < 2) {
    return { error: "Business name must be at least 2 characters" };
  }
  const result = await registerAccount({ ...parsed.data, organizationName: parsed.data.organizationName });
  if (!result.ok) return { error: result.error };

  await createSession(result.userId);
  redirect("/dashboard");
}

export async function signInAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const raw = fields(formData);
  const parsed = signInSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form and try again." };

  if (await isLocked(parsed.data.email)) {
    return { error: "Too many failed attempts. Try again in 15 minutes." };
  }

  const userId = await authenticateUser(parsed.data.email, parsed.data.password);
  if (!userId) {
    await recordFailure(parsed.data.email);
    return { error: "Email or password is incorrect." };
  }
  await clearFailures(parsed.data.email);

  if (raw.invite) {
    try {
      await acceptInvitation(userId, parsed.data.email, raw.invite);
    } catch (err) {
      if (err instanceof InvitationError) return { error: err.message };
      throw err;
    }
  }

  await createSession(userId);
  redirect("/dashboard");
}

/** For a signed-in user opening an invitation link: joins the organization. */
export async function acceptInviteAction(token: string): Promise<AuthState> {
  const ctx = await requireSession();
  try {
    await acceptInvitation(ctx.userId, ctx.email, token);
  } catch (err) {
    if (err instanceof InvitationError) return { error: err.message };
    throw err;
  }
  redirect("/dashboard");
}

export async function signOutAction(): Promise<void> {
  await destroySession();
  redirect("/login");
}

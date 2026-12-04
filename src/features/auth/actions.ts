"use server";

import { redirect } from "next/navigation";
import { createSession, destroySession } from "@/server/auth/session";
import { authenticateUser, registerAccount } from "@/server/services/accounts.service";
import { signInSchema, signUpSchema } from "./schemas";

export type AuthState = { error?: string } | undefined;

function fields(formData: FormData): Record<string, string> {
  return Object.fromEntries(
    Array.from(formData.entries()).map(([key, value]) => [key, typeof value === "string" ? value : ""]),
  );
}

export async function signUpAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = signUpSchema.safeParse(fields(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form and try again." };

  const result = await registerAccount(parsed.data);
  if (!result.ok) return { error: result.error };

  await createSession(result.userId);
  redirect("/dashboard");
}

export async function signInAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = signInSchema.safeParse(fields(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form and try again." };

  const userId = await authenticateUser(parsed.data.email, parsed.data.password);
  if (!userId) return { error: "Email or password is incorrect." };

  await createSession(userId);
  redirect("/dashboard");
}

export async function signOutAction(): Promise<void> {
  await destroySession();
  redirect("/login");
}

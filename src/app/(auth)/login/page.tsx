import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthForm } from "@/features/auth/auth-form";
import { signInAction } from "@/features/auth/actions";
import { getSessionContext } from "@/server/auth/session";
import { Reveal } from "@/components/motion/reveal";

export const instant = false;

export default async function LoginPage() {
  if (await getSessionContext()) redirect("/dashboard");

  return (
    <main className="ambient-glow relative flex min-h-dvh flex-1 items-center justify-center px-4 py-12">
      <Reveal className="w-full max-w-md">
        <div className="rounded-2xl border border-border bg-surface/80 p-8 shadow-2xl shadow-black/40 backdrop-blur">
          <p className="text-gradient text-sm font-semibold tracking-[0.3em]">OVRIKTA</p>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight">Welcome back</h1>
          <p className="mt-1 text-sm text-muted">Sign in to manage your contacts and pipeline.</p>

          <div className="mt-8">
            <AuthForm action={signInAction} mode="login" />
          </div>

          <p className="mt-6 text-center text-sm text-muted">
            New to OVRIKTA?{" "}
            <Link href="/signup" className="font-medium text-accent-2 hover:underline">
              Create an account
            </Link>
          </p>
        </div>
      </Reveal>
    </main>
  );
}

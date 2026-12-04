import Link from "next/link";
import { Sidebar } from "@/components/layout/sidebar";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/features/auth/actions";
import { requireSession } from "@/server/auth/session";

export const instant = false;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireSession();

  return (
    <div className="flex min-h-dvh flex-1 flex-col md:flex-row">
      <Sidebar />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-border px-4 py-3 sm:px-8">
          <div className="min-w-0">
            <Link href="/businesses" className="truncate text-sm font-medium hover:text-accent-2">
              {ctx.organizationName}
            </Link>
            <p className="truncate text-xs text-muted">
              {ctx.name} · {ctx.role}
            </p>
          </div>
          <form action={signOutAction}>
            <Button type="submit" variant="ghost">
              Sign out
            </Button>
          </form>
        </header>

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-8">{children}</main>
      </div>
    </div>
  );
}

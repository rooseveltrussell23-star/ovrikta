import Link from "next/link";
import { Reveal } from "@/components/motion/reveal";
import { buttonClass } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";
import { requireSession } from "@/server/auth/session";
import { getDashboardStats } from "@/server/services/contacts.service";
import { getPipelineBoard } from "@/server/services/pipeline.service";
import { countDueTasks } from "@/server/services/tasks.service";

// Authenticated, per-request data: render the whole route before responding.
export const instant = false;

export default async function DashboardPage() {
  const ctx = await requireSession();
  const [stats, board, dueTasks] = await Promise.all([
    getDashboardStats(ctx.organizationId),
    getPipelineBoard(ctx.organizationId),
    countDueTasks(ctx.organizationId),
  ]);
  const firstName = ctx.name.split(" ")[0];

  return (
    <div className="space-y-8">
      <Reveal>
        <p className="text-sm text-muted">Welcome back</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">
          Hello, <span className="text-gradient">{firstName}</span>
        </h1>
      </Reveal>

      <div className="grid gap-4 sm:grid-cols-3">
        <Reveal delay={0.05}>
          <StatTile label="Total contacts" value={stats.total} />
        </Reveal>
        <Reveal delay={0.1}>
          <StatTile label="Added this week" value={stats.addedThisWeek} />
        </Reveal>
        <Reveal delay={0.15}>
          <StatTile label="Open pipeline" value={formatMoney(board.openValueCents)} />
        </Reveal>
        <Reveal delay={0.2}>
          <StatTile label="Tasks due today or overdue" value={dueTasks} />
        </Reveal>
      </div>

      <Reveal delay={0.2}>
        <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg font-semibold">Recently added</h2>
            <Link href="/contacts" className={buttonClass("secondary", "h-9 text-xs")}>
              View all
            </Link>
          </div>

          {stats.recent.length === 0 ? (
            <div className="mt-6 rounded-xl border border-dashed border-border-strong p-8 text-center">
              <p className="text-sm text-muted">No contacts yet.</p>
              <Link href="/contacts/new" className={buttonClass("primary", "mt-4")}>
                Add your first contact
              </Link>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-border">
              {stats.recent.map((contact) => (
                <li key={contact.id}>
                  <Link
                    href={`/contacts/${contact.id}`}
                    className="flex items-center justify-between gap-4 py-3 transition hover:text-accent-2"
                  >
                    <span className="min-w-0 truncate font-medium">
                      {contact.firstName} {contact.lastName ?? ""}
                    </span>
                    <span className="truncate text-sm text-muted">{contact.company ?? contact.email ?? ""}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </Reveal>
    </div>
  );
}

function StatTile({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-5 transition hover:border-border-strong hover:bg-surface-2">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-3 text-4xl font-semibold tabular-nums text-gradient">
        {typeof value === "number" ? value.toLocaleString() : value}
      </p>
    </div>
  );
}

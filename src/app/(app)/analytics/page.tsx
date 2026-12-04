import { Reveal } from "@/components/motion/reveal";
import { requireSession } from "@/server/auth/session";
import { getAnalytics } from "@/server/services/analytics.service";
import { formatMoney } from "@/lib/format";

// Authenticated, per-request data: render the whole route before responding.
export const instant = false;

export default async function AnalyticsPage() {
  const ctx = await requireSession();
  const a = await getAnalytics(ctx.organizationId);

  const maxStage = Math.max(1, ...a.stages.map((s) => s.count));
  const maxDay = Math.max(1, ...a.activityByDay.map((d) => d.count));
  const winRate = a.winRate === null ? "—" : `${Math.round(a.winRate * 100)}%`;

  return (
    <div className="space-y-8">
      <Reveal>
        <h1 className="text-3xl font-semibold tracking-tight">Analytics</h1>
        <p className="mt-1 text-sm text-muted">Pipeline health, outcomes, and activity over the last few weeks.</p>
      </Reveal>

      <Reveal delay={0.05}>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Tile label="Open pipeline" value={formatMoney(a.openValueCents)} sub={`${a.openCount} open deals`} />
          <Tile label="Average deal" value={formatMoney(a.averageOpenValueCents)} sub="across open deals" />
          <Tile label="Win rate" value={winRate} sub="last 90 days" />
          <Tile label="Won" value={formatMoney(a.wonValueCents)} sub={`${a.wonCount} won · ${a.lostCount} lost`} />
        </div>
      </Reveal>

      <Reveal delay={0.1}>
        <section aria-label="Funnel" className="rounded-2xl border border-border bg-surface p-6">
          <h2 className="text-lg font-semibold">Open deals by stage</h2>
          <ul className="mt-5 space-y-4">
            {a.stages.map((stage) => (
              <li key={stage.id}>
                <div className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2">
                    <span aria-hidden className="size-2.5 rounded-full" style={{ background: stage.color }} />
                    {stage.name}
                  </span>
                  <span className="tabular-nums text-muted">
                    {stage.count} · {formatMoney(stage.valueCents)}
                  </span>
                </div>
                <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface-2">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-accent to-accent-2 transition-all"
                    style={{ width: `${(stage.count / maxStage) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      </Reveal>

      <Reveal delay={0.15}>
        <section aria-label="Activity" className="rounded-2xl border border-border bg-surface p-6">
          <h2 className="text-lg font-semibold">Logged activity, last 14 days</h2>
          <div className="mt-6 flex h-40 items-end gap-1.5" role="img" aria-label="Daily activity bars">
            {a.activityByDay.map((day) => (
              <div key={day.day} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1">
                <span className="text-[10px] tabular-nums text-muted">{day.count || ""}</span>
                <div
                  title={`${day.day}: ${day.count}`}
                  className="w-full rounded-t-md bg-accent/70 transition-all"
                  style={{ height: `${Math.max(day.count ? 6 : 2, (day.count / maxDay) * 100)}%` }}
                />
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted">Notes, calls, emails, and meetings logged on contacts and deals.</p>
        </section>
      </Reveal>

      <Reveal delay={0.2}>
        <section aria-label="Tasks" className="grid gap-4 sm:grid-cols-3">
          <Tile label="Completed (30 days)" value={String(a.tasks.completedLast30)} sub="tasks finished" />
          <Tile label="Open tasks" value={String(a.tasks.open)} sub="not yet completed" />
          <Tile label="Overdue" value={String(a.tasks.overdue)} sub="past their due date" />
        </section>
      </Reveal>
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-3 text-3xl font-semibold tabular-nums text-gradient">{value}</p>
      <p className="mt-1 text-xs text-muted">{sub}</p>
    </div>
  );
}

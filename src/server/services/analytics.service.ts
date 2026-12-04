import { and, count, eq, gte, isNull, sql, sum } from "drizzle-orm";
import { getDb } from "@/server/db";
import { activities, deals, pipelineStages, tasks } from "@/server/db/schema";
import { getToday } from "./tasks.service";

const DAY = 24 * 60 * 60 * 1000;

/**
 * Read-only reporting. Windows are computed in SQL with now() so they agree
 * with the database's clock and time zone, not the app server's.
 */
export async function getAnalytics(organizationId: string) {
  const db = getDb();
  const live = and(eq(deals.organizationId, organizationId), isNull(deals.deletedAt));

  const [openTotals] = await db
    .select({ count: count(), value: sum(deals.valueCents) })
    .from(deals)
    .where(and(live, eq(deals.status, "open")));

  const outcomes = await db
    .select({
      status: deals.status,
      count: count(),
      value: sum(deals.valueCents),
    })
    .from(deals)
    .where(and(live, sql`${deals.status} <> 'open'`, gte(deals.closedAt, sql`now() - interval '90 days'`)))
    .groupBy(deals.status);

  const won = outcomes.find((o) => o.status === "won");
  const lost = outcomes.find((o) => o.status === "lost");
  const wonCount = Number(won?.count ?? 0);
  const lostCount = Number(lost?.count ?? 0);

  const stageRows = await db
    .select({
      id: pipelineStages.id,
      name: pipelineStages.name,
      color: pipelineStages.color,
      position: pipelineStages.position,
      count: count(deals.id),
      value: sum(deals.valueCents),
    })
    .from(pipelineStages)
    .leftJoin(deals, and(eq(deals.stageId, pipelineStages.id), eq(deals.status, "open"), isNull(deals.deletedAt)))
    .where(eq(pipelineStages.organizationId, organizationId))
    .groupBy(pipelineStages.id, pipelineStages.name, pipelineStages.color, pipelineStages.position)
    .orderBy(pipelineStages.position);

  const dailyActivity = await db
    .select({
      day: sql<string>`to_char(date_trunc('day', ${activities.occurredAt}), 'YYYY-MM-DD')`,
      count: count(),
    })
    .from(activities)
    .where(and(eq(activities.organizationId, organizationId), gte(activities.occurredAt, sql`now() - interval '13 days'`)))
    .groupBy(sql`date_trunc('day', ${activities.occurredAt})`)
    .orderBy(sql`date_trunc('day', ${activities.occurredAt})`);

  const [taskRow] = await db
    .select({
      completed: sql<number>`count(*) filter (where ${tasks.completedAt} >= now() - interval '30 days')`,
      open: sql<number>`count(*) filter (where ${tasks.completedAt} is null)`,
      overdue: sql<number>`count(*) filter (where ${tasks.completedAt} is null and ${tasks.dueOn} < current_date)`,
    })
    .from(tasks)
    .where(and(eq(tasks.organizationId, organizationId), isNull(tasks.deletedAt)));

  const openCount = Number(openTotals?.count ?? 0);
  const openValueCents = Number(openTotals?.value ?? 0);
  const decided = wonCount + lostCount;

  return {
    openCount,
    openValueCents,
    averageOpenValueCents: openCount === 0 ? 0 : Math.round(openValueCents / openCount),
    wonCount,
    wonValueCents: Number(won?.value ?? 0),
    lostCount,
    winRate: decided === 0 ? null : wonCount / decided,
    stages: stageRows.map((s) => ({
      id: s.id,
      name: s.name,
      color: s.color,
      count: Number(s.count),
      valueCents: Number(s.value ?? 0),
    })),
    activityByDay: fillDays(dailyActivity, 14, await getToday()),
    tasks: {
      completedLast30: Number(taskRow?.completed ?? 0),
      open: Number(taskRow?.open ?? 0),
      overdue: Number(taskRow?.overdue ?? 0),
    },
  };
}

/** Returns one entry per day for the last `days` days, oldest first, with zero counts filled in. */
function fillDays(rows: { day: string; count: number }[], days: number, today: string) {
  const byDay = new Map(rows.map((r) => [r.day, Number(r.count)]));
  const out: { day: string; count: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(Date.parse(today) - i * DAY).toISOString().slice(0, 10);
    out.push({ day, count: byDay.get(day) ?? 0 });
  }
  return out;
}

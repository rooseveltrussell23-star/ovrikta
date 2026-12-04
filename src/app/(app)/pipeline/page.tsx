import Link from "next/link";
import { Reveal } from "@/components/motion/reveal";
import { buttonClass } from "@/components/ui/button";
import { moveDealAction, setDealStatusAction } from "@/features/deals/actions";
import { KanbanBoard } from "@/features/deals/kanban-board";
import { formatMoney } from "@/lib/format";
import { requireSession } from "@/server/auth/session";
import { getWonTotals } from "@/server/services/deals.service";
import { getPipelineBoard } from "@/server/services/pipeline.service";

// Authenticated, per-request data: render the whole route before responding.
export const instant = false;

export default async function PipelinePage() {
  const ctx = await requireSession();
  const [board, won] = await Promise.all([
    getPipelineBoard(ctx.organizationId),
    getWonTotals(ctx.organizationId),
  ]);

  return (
    <div className="space-y-6">
      <Reveal className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Pipeline</h1>
          <p className="mt-1 text-sm text-muted">
            {board.openCount} open {board.openCount === 1 ? "deal" : "deals"} worth{" "}
            <span className="text-foreground tabular-nums">{formatMoney(board.openValueCents)}</span>
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden rounded-xl border border-border bg-surface px-4 py-2 text-sm sm:block">
            <span className="text-muted">Won: </span>
            <span className="font-semibold tabular-nums text-success">{formatMoney(won.valueCents)}</span>
            <span className="text-muted"> · {won.count}</span>
          </div>
          <Link href="/deals/new" className={buttonClass("primary")}>
            New deal
          </Link>
        </div>
      </Reveal>

      <Reveal delay={0.05}>
        <p className="mb-3 text-xs text-muted">
          Drag cards between columns, or use the stage menu on each card.
        </p>
        <KanbanBoard stages={board.stages} moveAction={moveDealAction} statusAction={setDealStatusAction} />
      </Reveal>
    </div>
  );
}

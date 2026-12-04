"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { FormError } from "@/components/ui/field";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ActionResult } from "./actions";
import type { BoardStage, DealCard } from "@/server/services/pipeline.service";
import type { DealStatus } from "@/server/services/deals.service";

const DRAG_TYPE = "application/x-ovrikta-deal";

type Props = {
  stages: BoardStage[];
  moveAction: (dealId: string, stageId: string) => Promise<ActionResult>;
  statusAction: (dealId: string, status: DealStatus) => Promise<ActionResult>;
};

/**
 * Drag-and-drop pipeline board. Every move is also available from the per-card
 * stage menu, so keyboard, touch, and screen-reader users have the same actions.
 */
export function KanbanBoard({ stages, moveAction, statusAction }: Props) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  function run(task: () => Promise<ActionResult>) {
    setError(undefined);
    startTransition(async () => {
      const result = await task();
      if (result?.error) setError(result.error);
    });
  }

  function currentStageOf(dealId: string) {
    return stages.find((stage) => stage.deals.some((deal) => deal.id === dealId))?.id;
  }

  function handleDrop(event: React.DragEvent<HTMLElement>, stageId: string) {
    event.preventDefault();
    setDropTarget(null);
    const dealId = event.dataTransfer.getData(DRAG_TYPE);
    if (!dealId || currentStageOf(dealId) === stageId) return;
    run(() => moveAction(dealId, stageId));
  }

  return (
    <div className="space-y-3">
      <FormError message={error} />
      <div
        className={cn("flex items-start gap-4 overflow-x-auto pb-4", pending && "opacity-80")}
        aria-busy={pending}
      >
        {stages.map((stage) => (
          <section
            key={stage.id}
            aria-label={`${stage.name} stage`}
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              setDropTarget(stage.id);
            }}
            onDragLeave={() => setDropTarget((current) => (current === stage.id ? null : current))}
            onDrop={(event) => handleDrop(event, stage.id)}
            className={cn(
              "flex w-72 shrink-0 flex-col rounded-2xl border bg-surface p-3 transition",
              dropTarget === stage.id ? "border-accent ring-2 ring-accent/30" : "border-border",
            )}
          >
            <header className="flex items-center justify-between gap-2 px-1 pb-3">
              <div className="flex min-w-0 items-center gap-2">
                <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: stage.color }} />
                <h2 className="truncate text-sm font-semibold">{stage.name}</h2>
                <span className="text-xs tabular-nums text-muted">{stage.deals.length}</span>
              </div>
              <span className="shrink-0 text-xs tabular-nums text-muted">{formatMoney(stage.totalCents)}</span>
            </header>

            <div className="flex min-h-24 flex-col gap-2">
              {stage.deals.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border-strong p-4 text-center text-xs text-muted">
                  Drop a deal here
                </p>
              ) : (
                stage.deals.map((deal) => (
                  <DealCardView
                    key={deal.id}
                    deal={deal}
                    stages={stages}
                    currentStageId={stage.id}
                    onMove={(stageId) => run(() => moveAction(deal.id, stageId))}
                    onStatus={(status) => run(() => statusAction(deal.id, status))}
                  />
                ))
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function DealCardView({
  deal,
  stages,
  currentStageId,
  onMove,
  onStatus,
}: {
  deal: DealCard;
  stages: BoardStage[];
  currentStageId: string;
  onMove: (stageId: string) => void;
  onStatus: (status: DealStatus) => void;
}) {
  return (
    <article
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData(DRAG_TYPE, deal.id);
        event.dataTransfer.effectAllowed = "move";
      }}
      className="group cursor-grab rounded-xl border border-border bg-surface-2 p-3 transition hover:border-border-strong active:cursor-grabbing"
    >
      <Link href={`/deals/${deal.id}`} className="font-medium leading-snug hover:text-accent-2">
        {deal.title}
      </Link>
      {deal.contactName ? <p className="mt-1 truncate text-xs text-muted">{deal.contactName}</p> : null}

      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="text-sm font-semibold tabular-nums">{formatMoney(deal.valueCents, deal.currency)}</span>
        {deal.expectedCloseOn ? (
          <span className="text-xs text-muted tabular-nums">Close {deal.expectedCloseOn}</span>
        ) : null}
      </div>

      <div className="mt-3 flex items-center gap-1.5">
        <select
          aria-label={`Move ${deal.title} to stage`}
          value={currentStageId}
          onChange={(event) => onMove(event.target.value)}
          className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2 text-xs text-foreground outline-none focus:border-accent"
        >
          {stages.map((stage) => (
            <option key={stage.id} value={stage.id}>
              {stage.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => onStatus("won")}
          className="h-8 rounded-lg px-2.5 text-xs font-medium text-success hover:bg-success/10"
        >
          Won
        </button>
        <button
          type="button"
          onClick={() => onStatus("lost")}
          className="h-8 rounded-lg px-2.5 text-xs font-medium text-danger hover:bg-danger/10"
        >
          Lost
        </button>
      </div>
    </article>
  );
}

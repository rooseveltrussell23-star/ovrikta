import Link from "next/link";
import { notFound } from "next/navigation";
import { Reveal } from "@/components/motion/reveal";
import { ConfirmDeleteButton } from "@/components/ui/confirm-delete-button";
import { deleteDealAction, setDealStatusAction, updateDealAction } from "@/features/deals/actions";
import { DealForm } from "@/features/deals/deal-form";
import { DealStatusControls } from "@/features/deals/deal-status-controls";
import { formatMoney } from "@/lib/format";
import { ActivityForm } from "@/features/activities/activity-form";
import { Timeline } from "@/features/activities/timeline";
import { logActivityAction } from "@/features/tasks/actions";
import { requireSession } from "@/server/auth/session";
import { listActivities } from "@/server/services/activities.service";
import { listContactOptions } from "@/server/services/contacts.service";
import { getDeal } from "@/server/services/deals.service";
import { listStages } from "@/server/services/pipeline.service";

// Authenticated, per-request data: render the whole route before responding.
export const instant = false;

export default async function DealDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireSession();
  const deal = await getDeal(ctx.organizationId, id);
  if (!deal) notFound();

  const [stages, contacts] = await Promise.all([
    listStages(ctx.organizationId),
    listContactOptions(ctx.organizationId),
  ]);
  const stage = stages.find((s) => s.id === deal.stageId);
  const activities = await listActivities(ctx.organizationId, { kind: "deal", id: deal.id });
  const statusLabel = deal.status === "open" ? "Open" : deal.status === "won" ? "Won" : "Lost";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Reveal>
        <Link href="/pipeline" className="text-sm text-muted hover:text-foreground">
          ← Back to pipeline
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-semibold tracking-tight">{deal.title}</h1>
          <span className="rounded-full border border-border px-2.5 py-0.5 text-xs text-muted">{statusLabel}</span>
        </div>
        <p className="mt-1 text-sm text-muted">
          {formatMoney(deal.valueCents, deal.currency)}
          {stage && deal.status === "open" ? ` · in ${stage.name}` : ""}
          {deal.closedAt ? ` · closed ${deal.closedAt.toLocaleDateString()}` : ""}
        </p>
      </Reveal>

      <Reveal delay={0.05}>
        <div className="rounded-2xl border border-border bg-surface p-6">
          <p className="mb-4 text-sm font-medium">Status</p>
          <DealStatusControls status={deal.status} onChange={setDealStatusAction.bind(null, deal.id)} />
        </div>
      </Reveal>

      <Reveal delay={0.1}>
        <div className="rounded-2xl border border-border bg-surface p-6 sm:p-8">
          <DealForm
            action={updateDealAction.bind(null, deal.id)}
            contacts={contacts}
            defaults={{
              title: deal.title,
              value: deal.valueCents ? String(deal.valueCents / 100) : "",
              contactId: deal.contactId,
              expectedCloseOn: deal.expectedCloseOn,
            }}
            submitLabel="Save changes"
          />
        </div>
      </Reveal>

      <Reveal delay={0.12}>
        <section aria-label="Activity" className="space-y-6 rounded-2xl border border-border bg-surface p-6 sm:p-8">
          <h2 className="text-lg font-semibold">Activity</h2>
          <ActivityForm action={logActivityAction.bind(null, { kind: "deal", id: deal.id })} />
          <Timeline items={activities} />
        </section>
      </Reveal>

      <Reveal delay={0.15}>
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface p-6">
          <div>
            <p className="font-medium">Delete deal</p>
            <p className="text-sm text-muted">Removes this deal from the pipeline. The record is kept for audit.</p>
          </div>
          <ConfirmDeleteButton
            action={deleteDealAction.bind(null, deal.id)}
            label="Delete deal"
            message="Delete this deal? It will be removed from the pipeline."
          />
        </div>
      </Reveal>
    </div>
  );
}

import Link from "next/link";
import { Reveal } from "@/components/motion/reveal";
import { createDealAction } from "@/features/deals/actions";
import { DealForm } from "@/features/deals/deal-form";
import { requireSession } from "@/server/auth/session";
import { listContactOptions } from "@/server/services/contacts.service";
import { listStages } from "@/server/services/pipeline.service";

// Authenticated, per-request data: render the whole route before responding.
export const instant = false;

export default async function NewDealPage({ searchParams }: { searchParams: Promise<{ stage?: string }> }) {
  const ctx = await requireSession();
  const { stage } = await searchParams;
  const [stages, contacts] = await Promise.all([
    listStages(ctx.organizationId),
    listContactOptions(ctx.organizationId),
  ]);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Reveal>
        <Link href="/pipeline" className="text-sm text-muted hover:text-foreground">
          ← Back to pipeline
        </Link>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">New deal</h1>
      </Reveal>
      <Reveal delay={0.05}>
        <div className="rounded-2xl border border-border bg-surface p-6 sm:p-8">
          <DealForm
            action={createDealAction}
            stages={stages.map((s) => ({ id: s.id, name: s.name }))}
            contacts={contacts}
            defaults={{ stageId: stages.some((s) => s.id === stage) ? stage : undefined }}
            submitLabel="Create deal"
          />
        </div>
      </Reveal>
    </div>
  );
}

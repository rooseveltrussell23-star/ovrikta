import { Reveal } from "@/components/motion/reveal";
import { createWorkflowAction, deleteWorkflowAction, setWorkflowEnabledAction } from "@/features/automations/actions";
import { WorkflowForm } from "@/features/automations/workflow-form";
import { WorkflowRow, type WorkflowView } from "@/features/automations/workflow-row";
import { hasRole } from "@/server/auth/permissions";
import { requireSession } from "@/server/auth/session";
import { listStages } from "@/server/services/pipeline.service";
import { listRecentRuns, listWorkflows } from "@/server/services/workflows.service";

// Authenticated, per-request data: render the whole route before responding.
export const instant = false;

export default async function AutomationsPage() {
  const ctx = await requireSession();
  const [stages, rules, runs] = await Promise.all([
    listStages(ctx.organizationId),
    listWorkflows(ctx.organizationId),
    listRecentRuns(ctx.organizationId),
  ]);

  const stageNames = new Map(stages.map((s) => [s.id, s.name]));
  const views: WorkflowView[] = rules.map((rule) => ({
    id: rule.id,
    name: rule.name,
    enabled: rule.enabled,
    trigger: rule.trigger,
    triggerStageName: rule.triggerStageId ? stageNames.get(rule.triggerStageId) ?? null : null,
    action: rule.action,
    actionText: rule.actionText,
    dueInDays: rule.dueInDays,
  }));

  const nameById = new Map(rules.map((r) => [r.id, r.name]));

  return (
    <div className="space-y-6">
      <Reveal>
        <h1 className="text-3xl font-semibold tracking-tight">Automations</h1>
        <p className="mt-1 text-sm text-muted">
          Rules that create tasks or notes when something happens. They never send messages.
        </p>
      </Reveal>

      {hasRole(ctx, "admin") ? (
        <Reveal delay={0.05}>
          <section aria-label="New automation" className="rounded-2xl border border-border bg-surface p-6 sm:p-8">
            <h2 className="mb-5 text-lg font-semibold">New automation</h2>
            <WorkflowForm action={createWorkflowAction} stages={stages.map((s) => ({ id: s.id, name: s.name }))} />
          </section>
        </Reveal>
      ) : (
        <p className="text-sm text-muted">Only admins can create or change automations. You can view them below.</p>
      )}

      <Reveal delay={0.1}>
        <section aria-label="Your automations" className="rounded-2xl border border-border bg-surface p-6">
          <h2 className="text-lg font-semibold">Your automations</h2>
          {views.length === 0 ? (
            <p className="mt-4 text-sm text-muted">No automations yet. Create one above.</p>
          ) : (
            <ul className="mt-2 divide-y divide-border">
              {views.map((view) => (
                <WorkflowRow
                  key={view.id}
                  workflow={view}
                  onToggle={setWorkflowEnabledAction}
                  onDelete={deleteWorkflowAction}
                />
              ))}
            </ul>
          )}
        </section>
      </Reveal>

      <Reveal delay={0.15}>
        <section aria-label="Recent runs" className="rounded-2xl border border-border bg-surface p-6">
          <h2 className="text-lg font-semibold">Recent runs</h2>
          {runs.length === 0 ? (
            <p className="mt-4 text-sm text-muted">Nothing has run yet.</p>
          ) : (
            <ul className="mt-2 divide-y divide-border text-sm">
              {runs.map((run) => (
                <li key={run.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <span className="min-w-0 truncate">
                    {nameById.get(run.workflowId) ?? "Deleted automation"}
                    <span className="text-muted"> · {run.entityType}</span>
                  </span>
                  <span className="flex items-center gap-3 text-xs text-muted">
                    <span
                      className={
                        run.status === "success" ? "text-success" : "text-danger"
                      }
                    >
                      {run.status}
                    </span>
                    <time className="tabular-nums" dateTime={run.createdAt.toISOString()}>
                      {run.createdAt.toLocaleString()}
                    </time>
                  </span>
                  {run.error ? <p className="w-full text-xs text-danger">{run.error}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </Reveal>
    </div>
  );
}

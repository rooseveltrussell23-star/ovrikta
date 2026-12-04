import { and, eq } from "drizzle-orm";
import { addDaysIso } from "@/lib/dates";
import { getDb } from "@/server/db";
import { workflowRuns, workflows } from "@/server/db/schema";
import { logActivity } from "@/server/services/activities.service";
import { getToday, createTask } from "@/server/services/tasks.service";

export type TriggerEvent =
  | { trigger: "contact_created"; organizationId: string; actorId: string; contactId: string }
  | {
      trigger: "deal_stage_entered";
      organizationId: string;
      actorId: string;
      dealId: string;
      contactId: string | null;
      stageId: string;
    }
  | {
      trigger: "deal_won";
      organizationId: string;
      actorId: string;
      dealId: string;
      contactId: string | null;
    };

/**
 * Runs every enabled workflow that matches the event. Each run is recorded,
 * and one failing workflow never blocks the others or the user's own action.
 * Actions here write tasks and notes directly through the services, which do
 * not emit events, so automations cannot trigger each other.
 */
export async function runWorkflows(event: TriggerEvent): Promise<void> {
  const db = getDb();
  const candidates = await db
    .select()
    .from(workflows)
    .where(
      and(
        eq(workflows.organizationId, event.organizationId),
        eq(workflows.trigger, event.trigger),
        eq(workflows.enabled, true),
      ),
    );

  for (const workflow of candidates) {
    if (event.trigger === "deal_stage_entered" && workflow.triggerStageId !== event.stageId) continue;

    const actor = { organizationId: event.organizationId, userId: event.actorId };
    const subject =
      event.trigger === "contact_created"
        ? { kind: "contact" as const, id: event.contactId }
        : { kind: "deal" as const, id: event.dealId };

    let status: "success" | "failed" = "success";
    let error: string | null = null;
    try {
      if (workflow.action === "create_task") {
        const dueOn =
          workflow.dueInDays === null ? null : addDaysIso(await getToday(), workflow.dueInDays);
        await createTask(actor, {
          title: workflow.actionText,
          dueOn,
          contactId: event.contactId,
          dealId: subject.kind === "deal" ? subject.id : null,
        });
      } else {
        await logActivity(actor, subject, { type: "note", body: workflow.actionText });
      }
    } catch (err) {
      status = "failed";
      error = err instanceof Error ? err.message : "Automation failed";
    }

    await db.insert(workflowRuns).values({
      organizationId: event.organizationId,
      workflowId: workflow.id,
      entityType: subject.kind,
      entityId: subject.id,
      status,
      error,
    });
  }
}

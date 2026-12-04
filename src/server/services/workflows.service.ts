import { and, desc, eq } from "drizzle-orm";
import { writeAudit } from "@/server/audit/audit";
import { getDb } from "@/server/db";
import { NotFoundError } from "@/server/errors";
import { pipelineStages, workflowRuns, workflows } from "@/server/db/schema";
import type { Actor } from "./contacts.service";

export type WorkflowRow = typeof workflows.$inferSelect;
export type WorkflowRunRow = typeof workflowRuns.$inferSelect;

export type WorkflowInput = {
  name: string;
  trigger: "contact_created" | "deal_stage_entered" | "deal_won";
  triggerStageId: string | null;
  action: "create_task" | "log_note";
  actionText: string;
  dueInDays: number | null;
};

export class InvalidWorkflow extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidWorkflow";
  }
}

export async function listWorkflows(organizationId: string): Promise<WorkflowRow[]> {
  return getDb()
    .select()
    .from(workflows)
    .where(eq(workflows.organizationId, organizationId))
    .orderBy(desc(workflows.createdAt));
}

export async function listRecentRuns(organizationId: string, limit = 25): Promise<WorkflowRunRow[]> {
  return getDb()
    .select()
    .from(workflowRuns)
    .where(eq(workflowRuns.organizationId, organizationId))
    .orderBy(desc(workflowRuns.createdAt))
    .limit(limit);
}

export async function createWorkflow(actor: Actor, input: WorkflowInput): Promise<WorkflowRow> {
  const db = getDb();

  if (input.trigger === "deal_stage_entered") {
    if (!input.triggerStageId) throw new InvalidWorkflow("Choose the stage that starts this automation.");
    const [stage] = await db
      .select({ id: pipelineStages.id })
      .from(pipelineStages)
      .where(
        and(eq(pipelineStages.id, input.triggerStageId), eq(pipelineStages.organizationId, actor.organizationId)),
      )
      .limit(1);
    if (!stage) throw new NotFoundError("Stage not found");
  }

  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(workflows)
      .values({
        organizationId: actor.organizationId,
        name: input.name,
        trigger: input.trigger,
        triggerStageId: input.trigger === "deal_stage_entered" ? input.triggerStageId : null,
        action: input.action,
        actionText: input.actionText,
        dueInDays: input.action === "create_task" ? input.dueInDays : null,
      })
      .returning();

    await writeAudit(tx, {
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "workflow.created",
      entity: "workflow",
      entityId: row.id,
      diff: { trigger: row.trigger, action: row.action },
    });
    return row;
  });
}

export async function setWorkflowEnabled(actor: Actor, id: string, enabled: boolean): Promise<void> {
  await getDb().transaction(async (tx) => {
    const [row] = await tx
      .update(workflows)
      .set({ enabled })
      .where(and(eq(workflows.id, id), eq(workflows.organizationId, actor.organizationId)))
      .returning({ id: workflows.id });
    if (!row) throw new NotFoundError("Automation not found");

    await writeAudit(tx, {
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: enabled ? "workflow.enabled" : "workflow.disabled",
      entity: "workflow",
      entityId: id,
    });
  });
}

export async function deleteWorkflow(actor: Actor, id: string): Promise<void> {
  await getDb().transaction(async (tx) => {
    const [row] = await tx
      .delete(workflows)
      .where(and(eq(workflows.id, id), eq(workflows.organizationId, actor.organizationId)))
      .returning({ id: workflows.id });
    if (!row) throw new NotFoundError("Automation not found");

    await writeAudit(tx, {
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "workflow.deleted",
      entity: "workflow",
      entityId: id,
    });
  });
}

import { and, desc, eq, isNull, max } from "drizzle-orm";
import { writeAudit } from "@/server/audit/audit";
import { getDb } from "@/server/db";
import { InvalidStateError, NotFoundError } from "@/server/errors";
import { contacts, deals, pipelineStages } from "@/server/db/schema";
import type { Actor } from "./contacts.service";

export type DealStatus = "open" | "won" | "lost";
export type DealRow = typeof deals.$inferSelect;

export type DealInput = {
  title: string;
  valueCents: number;
  contactId: string | null;
  expectedCloseOn: string | null;
};

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

/** Loads a stage that belongs to the organization, or throws. */
async function requireStage(executor: Pick<Tx, "select">, organizationId: string, stageId: string) {
  const [stage] = await executor
    .select()
    .from(pipelineStages)
    .where(and(eq(pipelineStages.id, stageId), eq(pipelineStages.organizationId, organizationId)))
    .limit(1);
  if (!stage) throw new NotFoundError("Stage not found");
  return stage;
}

async function requireContact(executor: Pick<Tx, "select">, organizationId: string, contactId: string | null) {
  if (!contactId) return;
  const [row] = await executor
    .select({ id: contacts.id })
    .from(contacts)
    .where(
      and(eq(contacts.id, contactId), eq(contacts.organizationId, organizationId), isNull(contacts.deletedAt)),
    )
    .limit(1);
  if (!row) throw new NotFoundError("Contact not found");
}

/** Next sort position at the end of an open stage. */
async function nextPosition(executor: Pick<Tx, "select">, stageId: string): Promise<number> {
  const [row] = await executor
    .select({ top: max(deals.position) })
    .from(deals)
    .where(and(eq(deals.stageId, stageId), eq(deals.status, "open"), isNull(deals.deletedAt)));
  return row?.top === null || row?.top === undefined ? 0 : Number(row.top) + 1;
}

export async function createDeal(
  actor: Actor,
  input: DealInput & { stageId: string },
): Promise<DealRow> {
  return getDb().transaction(async (tx) => {
    const stage = await requireStage(tx, actor.organizationId, input.stageId);
    await requireContact(tx, actor.organizationId, input.contactId);

    const [row] = await tx
      .insert(deals)
      .values({
        organizationId: actor.organizationId,
        pipelineId: stage.pipelineId,
        stageId: stage.id,
        contactId: input.contactId,
        ownerId: actor.userId,
        title: input.title,
        valueCents: input.valueCents,
        expectedCloseOn: input.expectedCloseOn,
        position: await nextPosition(tx, stage.id),
      })
      .returning();

    await writeAudit(tx, {
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "deal.created",
      entity: "deal",
      entityId: row.id,
      diff: { title: row.title, valueCents: row.valueCents, stageId: row.stageId },
    });
    return row;
  });
}

export async function getDeal(organizationId: string, id: string): Promise<DealRow | null> {
  const [row] = await getDb()
    .select()
    .from(deals)
    .where(and(eq(deals.id, id), eq(deals.organizationId, organizationId), isNull(deals.deletedAt)))
    .limit(1);
  return row ?? null;
}

async function requireLiveDeal(tx: Tx, organizationId: string, id: string): Promise<DealRow> {
  const [row] = await tx
    .select()
    .from(deals)
    .where(and(eq(deals.id, id), eq(deals.organizationId, organizationId), isNull(deals.deletedAt)))
    .limit(1);
  if (!row) throw new NotFoundError("Deal not found");
  return row;
}

/** Edits the deal's details. Stage changes go through moveDeal. */
export async function updateDeal(actor: Actor, id: string, input: DealInput): Promise<DealRow> {
  return getDb().transaction(async (tx) => {
    const existing = await requireLiveDeal(tx, actor.organizationId, id);
    await requireContact(tx, actor.organizationId, input.contactId);

    const [row] = await tx
      .update(deals)
      .set({
        title: input.title,
        valueCents: input.valueCents,
        contactId: input.contactId,
        expectedCloseOn: input.expectedCloseOn,
        updatedAt: new Date(),
      })
      .where(eq(deals.id, id))
      .returning();

    const changed = (["title", "valueCents", "contactId", "expectedCloseOn"] as const).filter(
      (key) => existing[key] !== row[key],
    );
    await writeAudit(tx, {
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "deal.updated",
      entity: "deal",
      entityId: id,
      diff: { changedFields: changed },
    });
    return row;
  });
}

/** Moves an open deal to another stage in the same pipeline, at the end of that stage. */
export async function moveDeal(actor: Actor, dealId: string, stageId: string): Promise<void> {
  await getDb().transaction(async (tx) => {
    const deal = await requireLiveDeal(tx, actor.organizationId, dealId);
    if (deal.status !== "open") throw new InvalidStateError("Reopen this deal before moving it.");

    const target = await requireStage(tx, actor.organizationId, stageId);
    if (target.pipelineId !== deal.pipelineId) {
      throw new InvalidStateError("Deals can only move between stages of their own pipeline.");
    }
    if (target.id === deal.stageId) return;

    const from = deal.stageId;
    await tx
      .update(deals)
      .set({ stageId: target.id, position: await nextPosition(tx, target.id), updatedAt: new Date() })
      .where(eq(deals.id, dealId));

    await writeAudit(tx, {
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "deal.moved",
      entity: "deal",
      entityId: dealId,
      diff: { from, to: target.id },
    });
  });
}

/** Marks a deal won or lost, or reopens it into its current stage. */
export async function setDealStatus(actor: Actor, dealId: string, status: DealStatus): Promise<void> {
  await getDb().transaction(async (tx) => {
    const deal = await requireLiveDeal(tx, actor.organizationId, dealId);
    if (deal.status === status) return;

    const reopening = status === "open";
    await tx
      .update(deals)
      .set({
        status,
        closedAt: reopening ? null : new Date(),
        position: reopening ? await nextPosition(tx, deal.stageId) : deal.position,
        updatedAt: new Date(),
      })
      .where(eq(deals.id, dealId));

    await writeAudit(tx, {
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "deal.status_changed",
      entity: "deal",
      entityId: dealId,
      diff: { from: deal.status, to: status },
    });
  });
}

export async function deleteDeal(actor: Actor, id: string): Promise<void> {
  await getDb().transaction(async (tx) => {
    await requireLiveDeal(tx, actor.organizationId, id);
    await tx.update(deals).set({ deletedAt: new Date() }).where(eq(deals.id, id));
    await writeAudit(tx, {
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: "deal.deleted",
      entity: "deal",
      entityId: id,
    });
  });
}

/** Won deals, for the pipeline summary. */
export async function getWonTotals(organizationId: string) {
  const rows = await getDb()
    .select({ valueCents: deals.valueCents })
    .from(deals)
    .where(and(eq(deals.organizationId, organizationId), eq(deals.status, "won"), isNull(deals.deletedAt)))
    .orderBy(desc(deals.closedAt));
  return {
    count: rows.length,
    valueCents: rows.reduce((sum, row) => sum + row.valueCents, 0),
  };
}

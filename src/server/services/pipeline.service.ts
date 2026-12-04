import { and, asc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/server/db";
import { contacts, deals, pipelines, pipelineStages } from "@/server/db/schema";

export const DEFAULT_STAGES = [
  { name: "Lead", color: "#64748b" },
  { name: "Qualified", color: "#22d3ee" },
  { name: "Proposal", color: "#8b5cf6" },
  { name: "Negotiation", color: "#f59e0b" },
] as const;

/**
 * Returns the organization's first pipeline, creating "Sales" with default
 * stages on first use. Organizations created before this milestone get theirs here.
 */
export async function ensureDefaultPipeline(organizationId: string): Promise<string> {
  const db = getDb();
  const [existing] = await db
    .select({ id: pipelines.id })
    .from(pipelines)
    .where(eq(pipelines.organizationId, organizationId))
    .orderBy(asc(pipelines.position))
    .limit(1);
  if (existing) return existing.id;

  return db.transaction(async (tx) => {
    const [pipeline] = await tx
      .insert(pipelines)
      .values({ organizationId, name: "Sales", position: 0 })
      .returning({ id: pipelines.id });

    await tx.insert(pipelineStages).values(
      DEFAULT_STAGES.map((stage, index) => ({
        organizationId,
        pipelineId: pipeline.id,
        name: stage.name,
        color: stage.color,
        position: index,
      })),
    );
    return pipeline.id;
  });
}

export type StageRow = typeof pipelineStages.$inferSelect;

export async function listStages(organizationId: string): Promise<StageRow[]> {
  const pipelineId = await ensureDefaultPipeline(organizationId);
  return getDb()
    .select()
    .from(pipelineStages)
    .where(and(eq(pipelineStages.organizationId, organizationId), eq(pipelineStages.pipelineId, pipelineId)))
    .orderBy(asc(pipelineStages.position));
}

export type DealCard = {
  id: string;
  stageId: string;
  title: string;
  valueCents: number;
  currency: string;
  expectedCloseOn: string | null;
  contactId: string | null;
  contactName: string | null;
};

export type BoardStage = {
  id: string;
  name: string;
  color: string;
  deals: DealCard[];
  totalCents: number;
};

/** Open deals grouped by stage, plus pipeline totals. Closed deals leave the board. */
export async function getPipelineBoard(organizationId: string) {
  const db = getDb();
  const pipelineId = await ensureDefaultPipeline(organizationId);
  const stages = await listStages(organizationId);

  const openRows = await db
    .select({
      id: deals.id,
      stageId: deals.stageId,
      title: deals.title,
      valueCents: deals.valueCents,
      currency: deals.currency,
      expectedCloseOn: deals.expectedCloseOn,
      contactId: deals.contactId,
      contactFirstName: contacts.firstName,
      contactLastName: contacts.lastName,
    })
    .from(deals)
    .leftJoin(contacts, eq(contacts.id, deals.contactId))
    .where(
      and(
        eq(deals.organizationId, organizationId),
        eq(deals.pipelineId, pipelineId),
        eq(deals.status, "open"),
        isNull(deals.deletedAt),
      ),
    )
    .orderBy(asc(deals.position), asc(deals.createdAt));

  const board: BoardStage[] = stages.map((stage) => {
    const cards: DealCard[] = openRows
      .filter((row) => row.stageId === stage.id)
      .map((row) => ({
        id: row.id,
        stageId: row.stageId,
        title: row.title,
        valueCents: row.valueCents,
        currency: row.currency,
        expectedCloseOn: row.expectedCloseOn,
        contactId: row.contactId,
        contactName: row.contactFirstName
          ? `${row.contactFirstName} ${row.contactLastName ?? ""}`.trim()
          : null,
      }));
    return {
      id: stage.id,
      name: stage.name,
      color: stage.color,
      deals: cards,
      totalCents: cards.reduce((sum, card) => sum + card.valueCents, 0),
    };
  });

  const openValueCents = openRows.reduce((sum, row) => sum + row.valueCents, 0);
  return { stages: board, openValueCents, openCount: openRows.length };
}

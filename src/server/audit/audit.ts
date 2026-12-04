import type { Db } from "@/server/db";
import { auditLog } from "@/server/db/schema";

export type AuditEntry = {
  organizationId: string;
  actorId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  diff?: Record<string, unknown>;
};

/**
 * Appends an audit record. Accepts the main client or a transaction handle so
 * the audit row commits atomically with the change it describes.
 */
export async function writeAudit(executor: Pick<Db, "insert">, entry: AuditEntry): Promise<void> {
  await executor.insert(auditLog).values({
    organizationId: entry.organizationId,
    actorId: entry.actorId,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId,
    diff: entry.diff ?? {},
  });
}

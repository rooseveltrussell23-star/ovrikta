import { and, asc, eq } from "drizzle-orm";
import { writeAudit } from "@/server/audit/audit";
import { getDb } from "@/server/db";
import { NotFoundError } from "@/server/errors";
import { memberships, organizations, sessions } from "@/server/db/schema";
import { ensureDefaultPipeline } from "./pipeline.service";

export type BusinessRow = { id: string; name: string; role: "owner" | "admin" | "member" };

export class BusinessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BusinessError";
  }
}

/** Every business the user belongs to, oldest first. */
export async function listBusinesses(userId: string): Promise<BusinessRow[]> {
  return getDb()
    .select({ id: organizations.id, name: organizations.name, role: memberships.role })
    .from(memberships)
    .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
    .where(eq(memberships.userId, userId))
    .orderBy(asc(memberships.createdAt));
}

/** Makes a business the active one for this session. Refuses businesses the user is not in. */
export async function switchBusiness(userId: string, sessionTokenHash: string, organizationId: string): Promise<void> {
  const db = getDb();
  const [membership] = await db
    .select({ organizationId: memberships.organizationId })
    .from(memberships)
    .where(and(eq(memberships.userId, userId), eq(memberships.organizationId, organizationId)))
    .limit(1);
  if (!membership) throw new NotFoundError("Business not found");

  await db
    .update(sessions)
    .set({ activeOrganizationId: organizationId })
    .where(and(eq(sessions.tokenHash, sessionTokenHash), eq(sessions.userId, userId)));
}

/** Creates a new business owned by the user and switches the session into it. */
export async function createBusiness(
  userId: string,
  sessionTokenHash: string,
  name: string,
): Promise<{ id: string }> {
  const trimmed = name.trim();
  if (trimmed.length < 2) throw new BusinessError("Business name must be at least 2 characters.");

  const db = getDb();
  const org = await db.transaction(async (tx) => {
    const [row] = await tx.insert(organizations).values({ name: trimmed }).returning({ id: organizations.id });
    await tx.insert(memberships).values({ userId, organizationId: row.id, role: "owner" });
    await writeAudit(tx, {
      organizationId: row.id,
      actorId: userId,
      action: "organization.created",
      entity: "organization",
      entityId: row.id,
    });
    return row;
  });

  await ensureDefaultPipeline(org.id);
  await db
    .update(sessions)
    .set({ activeOrganizationId: org.id })
    .where(and(eq(sessions.tokenHash, sessionTokenHash), eq(sessions.userId, userId)));
  return { id: org.id };
}

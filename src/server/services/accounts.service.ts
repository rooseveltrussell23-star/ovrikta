import { eq } from "drizzle-orm";
import { writeAudit } from "@/server/audit/audit";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { getDb } from "@/server/db";
import { memberships, organizations, users } from "@/server/db/schema";

export type RegisterResult =
  | { ok: true; userId: string; organizationId: string }
  | { ok: false; error: string };

const UNIQUE_VIOLATION = "23505";

export async function registerAccount(input: {
  name: string;
  email: string;
  password: string;
  organizationName: string;
}): Promise<RegisterResult> {
  const db = getDb();
  const passwordHash = await hashPassword(input.password);

  try {
    return await db.transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({ email: input.email, name: input.name, passwordHash })
        .returning({ id: users.id });
      const [org] = await tx
        .insert(organizations)
        .values({ name: input.organizationName })
        .returning({ id: organizations.id });

      await tx.insert(memberships).values({ userId: user.id, organizationId: org.id, role: "owner" });
      await writeAudit(tx, {
        organizationId: org.id,
        actorId: user.id,
        action: "organization.created",
        entity: "organization",
        entityId: org.id,
      });

      return { ok: true as const, userId: user.id, organizationId: org.id };
    });
  } catch (err) {
    if (typeof err === "object" && err !== null && "code" in err && err.code === UNIQUE_VIOLATION) {
      return { ok: false, error: "An account with this email already exists." };
    }
    throw err;
  }
}

/**
 * Returns the user id when the credentials are valid, otherwise null.
 * Always runs a hash comparison so response timing does not reveal which
 * emails are registered.
 */
export async function authenticateUser(email: string, password: string): Promise<string | null> {
  const [user] = await getDb()
    .select({ id: users.id, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  const placeholder = "scrypt$32768$AAAAAAAAAAAAAAAAAAAAAA==$AAAA";
  const valid = await verifyPassword(password, user?.passwordHash ?? placeholder);
  return user && valid ? user.id : null;
}

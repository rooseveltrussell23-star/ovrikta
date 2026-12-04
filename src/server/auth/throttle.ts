import { and, count, eq, gt, lt } from "drizzle-orm";
import { getDb } from "@/server/db";
import { loginFailures } from "@/server/db/schema";

/** Five failures within 15 minutes locks sign-in for that email until the window passes. */
export const MAX_FAILURES = 5;
export const WINDOW_MINUTES = 15;

const windowStart = () => new Date(Date.now() - WINDOW_MINUTES * 60 * 1000);

function keyFor(email: string): string {
  return email.trim().toLowerCase();
}

/** True when sign-in for this email is currently locked. Same answer for known and unknown emails. */
export async function isLocked(email: string): Promise<boolean> {
  const [row] = await getDb()
    .select({ total: count() })
    .from(loginFailures)
    .where(and(eq(loginFailures.emailKey, keyFor(email)), gt(loginFailures.createdAt, windowStart())));
  return Number(row?.total ?? 0) >= MAX_FAILURES;
}

export async function recordFailure(email: string): Promise<void> {
  const key = keyFor(email);
  const db = getDb();
  await db.insert(loginFailures).values({ emailKey: key });
  // Keep the table small: drop this email's expired rows while we are here.
  await db
    .delete(loginFailures)
    .where(and(eq(loginFailures.emailKey, key), lt(loginFailures.createdAt, windowStart())));
}

/** Called after a successful sign-in so a user who recovers is not penalised further. */
export async function clearFailures(email: string): Promise<void> {
  await getDb().delete(loginFailures).where(eq(loginFailures.emailKey, keyFor(email)));
}

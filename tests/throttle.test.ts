import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { clearFailures, isLocked, MAX_FAILURES, recordFailure } from "@/server/auth/throttle";
import { getDb } from "@/server/db";
import { loginFailures } from "@/server/db/schema";

describe("sign-in throttling", () => {
  const email = `throttle-${randomUUID().slice(0, 8)}@test.invalid`;

  beforeEach(async () => {
    await clearFailures(email);
  });

  afterAll(async () => {
    await getDb().delete(loginFailures).where(eq(loginFailures.emailKey, email));
  });

  it("locks after the maximum number of failures within the window", async () => {
    for (let i = 0; i < MAX_FAILURES - 1; i++) await recordFailure(email);
    expect(await isLocked(email)).toBe(false);

    await recordFailure(email);
    expect(await isLocked(email)).toBe(true);
  });

  it("treats email case and surrounding spaces as the same account", async () => {
    for (let i = 0; i < MAX_FAILURES; i++) await recordFailure(`  ${email.toUpperCase()} `);
    expect(await isLocked(email)).toBe(true);
  });

  it("unlocks once failures are cleared, as after a successful sign-in", async () => {
    for (let i = 0; i < MAX_FAILURES; i++) await recordFailure(email);
    expect(await isLocked(email)).toBe(true);

    await clearFailures(email);
    expect(await isLocked(email)).toBe(false);
  });

  it("ignores failures older than the window", async () => {
    const old = new Date(Date.now() - 60 * 60 * 1000);
    for (let i = 0; i < MAX_FAILURES; i++) {
      await getDb().insert(loginFailures).values({ emailKey: email, createdAt: old });
    }
    expect(await isLocked(email)).toBe(false);
  });
});

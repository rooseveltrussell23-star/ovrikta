import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/server/db";
import { auditLog, contacts, messages, organizations, users } from "@/server/db/schema";
import { registerAccount } from "@/server/services/accounts.service";
import { createContact } from "@/server/services/contacts.service";
import { InvalidRecipient, sendMessage } from "@/server/services/messaging.service";
import { isStopMessage, normalisePhone, recordSmsStop, setOptOut } from "@/server/services/optout.service";
import { devProvider } from "@/server/messaging/provider";

describe("opt-out rules (pure)", () => {
  it("recognises STOP keywords regardless of case and spacing", () => {
    expect(isStopMessage("stop")).toBe(true);
    expect(isStopMessage("  Unsubscribe \n")).toBe(true);
    expect(isStopMessage("please stop texting")).toBe(false);
    expect(isStopMessage("STARTED")).toBe(false);
  });

  it("normalises phone numbers to digits with an optional leading plus", () => {
    expect(normalisePhone("+1 (555) 010-0123")).toBe("+15550100123");
    expect(normalisePhone("555.010.0123")).toBe("5550100123");
  });
});

/** Integration tests against the local dev database. */
describe("opt-out enforcement (tenant-scoped)", () => {
  const suffix = randomUUID().slice(0, 8);
  const phone = "+15557770199";
  let a: { userId: string; organizationId: string };
  let b: { userId: string; organizationId: string };
  let contactA: string;
  let contactB: string;

  beforeAll(async () => {
    const first = await registerAccount({
      name: "Opt A",
      email: `opt-a-${suffix}@test.invalid`,
      password: "password-a-123",
      organizationName: "Opt Org A",
    });
    const second = await registerAccount({
      name: "Opt B",
      email: `opt-b-${suffix}@test.invalid`,
      password: "password-b-123",
      organizationName: "Opt Org B",
    });
    if (!first.ok || !second.ok) throw new Error("Failed to create test accounts");
    a = { userId: first.userId, organizationId: first.organizationId };
    b = { userId: second.userId, organizationId: second.organizationId };

    const ca = await createContact(
      { organizationId: a.organizationId, userId: a.userId },
      { firstName: "Sms", lastName: "A", email: `sms-a-${suffix}@example.test`, phone, company: "", source: "" },
    );
    const cb = await createContact(
      { organizationId: b.organizationId, userId: b.userId },
      { firstName: "Sms", lastName: "B", email: "", phone, company: "", source: "" },
    );
    contactA = ca.id;
    contactB = cb.id;
  });

  afterAll(async () => {
    const db = getDb();
    for (const org of [a, b]) {
      await db.delete(messages).where(eq(messages.organizationId, org.organizationId));
      await db.delete(auditLog).where(eq(auditLog.organizationId, org.organizationId));
      await db.delete(contacts).where(eq(contacts.organizationId, org.organizationId));
      await db.delete(organizations).where(eq(organizations.id, org.organizationId));
      await db.delete(users).where(eq(users.id, org.userId));
    }
  });

  it("a STOP reply opts the number out in every business that has it", async () => {
    const updated = await recordSmsStop(phone);
    expect(updated).toBe(2);

    const rows = await getDb().select({ smsOptedOutAt: contacts.smsOptedOutAt }).from(contacts).where(eq(contacts.id, contactA));
    expect(rows[0].smsOptedOutAt).toBeInstanceOf(Date);
  });

  it("a repeated STOP does not change anything", async () => {
    expect(await recordSmsStop(phone)).toBe(0);
  });

  it("blocks SMS to an opted-out contact before the provider is called", async () => {
    let called = false;
    const spy = {
      name: "spy",
      async send() {
        called = true;
        return { providerMessageId: "x" };
      },
    };
    await expect(
      sendMessage(
        { organizationId: a.organizationId, userId: a.userId },
        contactA,
        { channel: "sms", subject: null, body: "Hello again" },
        spy,
      ),
    ).rejects.toBeInstanceOf(InvalidRecipient);
    expect(called).toBe(false);
  });

  it("email is unaffected by an SMS opt-out", async () => {
    const row = await sendMessage(
      { organizationId: a.organizationId, userId: a.userId },
      contactA,
      { channel: "email", subject: "Hi", body: "Still wanted" },
      devProvider,
    );
    expect(row.status).toBe("sent");
  });

  it("staff can record and clear an email unsubscribe", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    await setOptOut(actor, contactA, "email", true);
    await expect(
      sendMessage(actor, contactA, { channel: "email", subject: "Hi", body: "Blocked" }, devProvider),
    ).rejects.toBeInstanceOf(InvalidRecipient);

    await setOptOut(actor, contactA, "email", false);
    const row = await sendMessage(actor, contactA, { channel: "email", subject: "Hi", body: "Back again" }, devProvider);
    expect(row.status).toBe("sent");
  });

  it("does not let another business change this contact's opt-out", async () => {
    await expect(
      setOptOut({ organizationId: b.organizationId, userId: b.userId }, contactA, "sms", true),
    ).rejects.toThrow(/not found/i);
    expect(contactB).toBeDefined();
  });
});

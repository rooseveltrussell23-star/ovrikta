import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/server/db";
import { auditLog, messages, organizations, users } from "@/server/db/schema";
import { getMessageProvider, devProvider, type MessageProvider } from "@/server/messaging/provider";
import { registerAccount } from "@/server/services/accounts.service";
import { createContact, NotFoundError } from "@/server/services/contacts.service";
import { InvalidRecipient, listMessages, sendMessage } from "@/server/services/messaging.service";

/**
 * Integration tests against the local dev database. Each run creates two
 * isolated organizations and removes them afterwards.
 */
describe("messaging (tenant-scoped, provider-backed)", () => {
  const suffix = randomUUID().slice(0, 8);
  let a: { userId: string; organizationId: string };
  let b: { userId: string; organizationId: string };
  let contactId: string;
  let phoneOnlyContactId: string;

  const failingProvider: MessageProvider = {
    name: "test-failing",
    async send() {
      throw new Error("carrier rejected the message");
    },
  };

  beforeAll(async () => {
    const first = await registerAccount({
      name: "Msg Owner A",
      email: `msg-a-${suffix}@test.invalid`,
      password: "password-a-123",
      organizationName: "Msg Org A",
    });
    const second = await registerAccount({
      name: "Msg Owner B",
      email: `msg-b-${suffix}@test.invalid`,
      password: "password-b-123",
      organizationName: "Msg Org B",
    });
    if (!first.ok || !second.ok) throw new Error("Failed to create test accounts");
    a = { userId: first.userId, organizationId: first.organizationId };
    b = { userId: second.userId, organizationId: second.organizationId };

    const actor = { organizationId: a.organizationId, userId: a.userId };
    const contact = await createContact(actor, {
      firstName: "Hedy",
      lastName: "Lamarr",
      email: `hedy-${suffix}@example.test`,
      phone: "+15555550123",
      company: "",
      source: "",
    });
    contactId = contact.id;

    const phoneOnly = await createContact(actor, {
      firstName: "Phone",
      lastName: "Only",
      email: "",
      phone: "+15555550199",
      company: "",
      source: "",
    });
    phoneOnlyContactId = phoneOnly.id;
  });

  afterAll(async () => {
    const db = getDb();
    for (const org of [a, b]) {
      await db.delete(messages).where(eq(messages.organizationId, org.organizationId));
      await db.delete(auditLog).where(eq(auditLog.organizationId, org.organizationId));
      await db.delete(organizations).where(eq(organizations.id, org.organizationId));
      await db.delete(users).where(eq(users.id, org.userId));
    }
  });

  afterEach(() => {
    delete process.env.MESSAGING_PROVIDER;
  });

  it("sends an email through the provider and records it as sent", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    const row = await sendMessage(actor, contactId, {
      channel: "email",
      subject: "Hello",
      body: "Great to meet you.",
    });

    expect(row.status).toBe("sent");
    expect(row.providerName).toBe("dev");
    expect(row.providerMessageId).toMatch(/^dev_/);
    expect(row.toAddress).toContain("@example.test");
    expect(row.sentAt).toBeInstanceOf(Date);

    const history = await listMessages(a.organizationId, contactId);
    expect(history[0]?.id).toBe(row.id);
  });

  it("records a provider failure as failed, with the reason, and does not throw", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    const row = await sendMessage(
      actor,
      contactId,
      { channel: "sms", subject: null, body: "Are you free Thursday?" },
      failingProvider,
    );

    expect(row.status).toBe("failed");
    expect(row.errorMessage).toBe("carrier rejected the message");
    expect(row.providerMessageId).toBeNull();
    expect(row.providerName).toBe("test-failing");
  });

  it("sends SMS to the contact's phone number", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    const row = await sendMessage(actor, contactId, { channel: "sms", subject: null, body: "Hi from OVRIKTA" });
    expect(row.channel).toBe("sms");
    expect(row.toAddress).toBe("+15555550123");
    expect(row.subject).toBeNull();
  });

  it("refuses email to a contact without an address, and never calls the provider", async () => {
    const actor = { organizationId: a.organizationId, userId: a.userId };
    let called = false;
    const spy: MessageProvider = {
      name: "spy",
      async send() {
        called = true;
        return { providerMessageId: "x" };
      },
    };

    await expect(
      sendMessage(actor, phoneOnlyContactId, { channel: "email", subject: "Hi", body: "Hello" }, spy),
    ).rejects.toBeInstanceOf(InvalidRecipient);
    expect(called).toBe(false);
  });

  it("does not send to another organization's contact", async () => {
    const actorB = { organizationId: b.organizationId, userId: b.userId };
    await expect(
      sendMessage(actorB, contactId, { channel: "sms", subject: null, body: "Sneaky" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(listMessages(b.organizationId, contactId)).resolves.toEqual([]);
  });

  it("selects the dev provider by default and refuses unknown providers", () => {
    expect(getMessageProvider()).toBe(devProvider);

    process.env.MESSAGING_PROVIDER = "twilio";
    expect(() => getMessageProvider()).toThrow(/not configured/);
  });
});

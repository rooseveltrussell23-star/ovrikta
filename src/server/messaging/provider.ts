import { randomUUID } from "node:crypto";

export type OutboundMessage = {
  channel: "sms" | "email";
  to: string;
  subject: string | null;
  body: string;
};

export type SendResult = { providerMessageId: string };

/**
 * A delivery backend for SMS or email. Implementations must not log message
 * bodies or recipient addresses: both are personal data.
 */
export interface MessageProvider {
  readonly name: string;
  send(message: OutboundMessage): Promise<SendResult>;
}

/**
 * Local provider used until a real SMS/email account is connected. It accepts
 * every message and returns a synthetic id, so the full flow can be tested
 * without delivering anything to a real person.
 */
export const devProvider: MessageProvider = {
  name: "dev",
  async send() {
    return { providerMessageId: `dev_${randomUUID()}` };
  },
};

/**
 * Returns the configured provider. Only "dev" is implemented. Selecting any
 * other provider fails loudly, so nothing is ever sent by accident.
 */
export function getMessageProvider(): MessageProvider {
  const configured = process.env.MESSAGING_PROVIDER ?? "dev";
  if (configured === "dev") return devProvider;
  throw new Error(`Messaging provider "${configured}" is not configured in this build.`);
}

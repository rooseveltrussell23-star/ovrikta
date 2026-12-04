import { z } from "zod";

export const composeSchema = z
  .object({
    channel: z.enum(["sms", "email"], { message: "Choose SMS or email" }),
    subject: z.string().trim().max(200, "Subject must be 200 characters or fewer").optional(),
    body: z.string().trim().min(1, "Write a message").max(1600, "Keep it under 1600 characters"),
  })
  .refine((v) => v.channel !== "email" || (v.subject ?? "").length > 0, {
    message: "Add a subject for email",
    path: ["subject"],
  });

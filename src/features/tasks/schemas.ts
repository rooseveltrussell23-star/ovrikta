import { z } from "zod";

const isoDate = /^\d{4}-\d{2}-\d{2}$/;
/** Absent fields (not in the form) and empty strings both mean "no link". */
const optionalUuid = z
  .string()
  .trim()
  .optional()
  .refine((v) => !v || z.uuid().safeParse(v).success, "Choose a valid record");

export const taskSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200, "Title must be 200 characters or fewer"),
  dueOn: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || (isoDate.test(v) && !Number.isNaN(Date.parse(v))), "Use a valid date"),
  contactId: optionalUuid,
  dealId: optionalUuid,
});

export type TaskFormData = z.infer<typeof taskSchema>;

export function toTaskInput(data: TaskFormData) {
  return {
    title: data.title,
    dueOn: data.dueOn || null,
    contactId: data.contactId || null,
    dealId: data.dealId || null,
  };
}

export const activitySchema = z.object({
  type: z.enum(["note", "call", "email", "meeting"], { message: "Choose an activity type" }),
  body: z.string().trim().min(1, "Write a short note").max(5000, "Keep it under 5000 characters"),
});

export const ACTIVITY_LABELS: Record<string, string> = {
  note: "Note",
  call: "Call",
  email: "Email",
  meeting: "Meeting",
};

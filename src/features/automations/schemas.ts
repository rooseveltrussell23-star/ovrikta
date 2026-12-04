import { z } from "zod";

export const TRIGGER_LABELS: Record<string, string> = {
  contact_created: "A contact is created",
  deal_stage_entered: "A deal enters a stage",
  deal_won: "A deal is marked won",
};

export const ACTION_LABELS: Record<string, string> = {
  create_task: "Create a task",
  log_note: "Log a note on the record",
};

export const workflowSchema = z
  .object({
    name: z.string().trim().min(1, "Name this automation").max(80, "Name must be 80 characters or fewer"),
    trigger: z.enum(["contact_created", "deal_stage_entered", "deal_won"], { message: "Choose a trigger" }),
    triggerStageId: z.string().optional(),
    action: z.enum(["create_task", "log_note"], { message: "Choose an action" }),
    actionText: z.string().trim().min(1, "Describe the task or note").max(500, "Keep it under 500 characters"),
    dueInDays: z
      .string()
      .trim()
      .refine((v) => v === "" || (/^\d{1,3}$/.test(v) && Number(v) <= 365), "Enter whole days from 0 to 365"),
  });

export type WorkflowFormData = z.infer<typeof workflowSchema>;

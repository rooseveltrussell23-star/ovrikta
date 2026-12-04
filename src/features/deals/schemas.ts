import { z } from "zod";

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

export const dealSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(160, "Title must be 160 characters or fewer"),
  value: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d{1,9}(\.\d{1,2})?$/.test(v), "Enter an amount like 1500 or 1500.50"),
  /** Required when creating; edits move deals on the board instead. */
  stageId: z.string().optional(),
  contactId: z
    .string()
    .trim()
    .refine((v) => v === "" || z.uuid().safeParse(v).success, "Choose a valid contact"),
  expectedCloseOn: z
    .string()
    .trim()
    .refine((v) => v === "" || (isoDate.test(v) && !Number.isNaN(Date.parse(v))), "Use a valid date"),
});

export type DealFormData = z.infer<typeof dealSchema>;

export function toDealInput(data: DealFormData) {
  return {
    title: data.title,
    valueCents: data.value === "" ? 0 : Math.round(Number.parseFloat(data.value) * 100),
    contactId: data.contactId === "" ? null : data.contactId,
    expectedCloseOn: data.expectedCloseOn === "" ? null : data.expectedCloseOn,
  };
}

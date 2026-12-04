import { z } from "zod";

const optionalText = (max: number, label: string) =>
  z.string().trim().max(max, `${label} must be ${max} characters or fewer`);

export const contactSchema = z.object({
  firstName: z
    .string()
    .trim()
    .min(1, "First name is required")
    .max(80, "First name must be 80 characters or fewer"),
  lastName: optionalText(80, "Last name"),
  email: optionalText(254, "Email").refine(
    (value) => value === "" || z.email().safeParse(value).success,
    "Enter a valid email address",
  ),
  phone: optionalText(40, "Phone"),
  company: optionalText(120, "Company"),
  source: optionalText(60, "Source"),
});

export type ContactInput = z.infer<typeof contactSchema>;

/** Converts an empty string to null for storage and lowercases emails. */
export function toContactRecord(input: ContactInput) {
  const nullable = (value: string) => (value === "" ? null : value);
  return {
    firstName: input.firstName,
    lastName: nullable(input.lastName),
    email: input.email === "" ? null : input.email.toLowerCase(),
    phone: nullable(input.phone),
    company: nullable(input.company),
    source: nullable(input.source),
  };
}

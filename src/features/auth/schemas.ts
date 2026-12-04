import { z } from "zod";

const email = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Email is required")
  .max(254, "Email must be 254 characters or fewer")
  .pipe(z.email("Enter a valid email address"));

/** Business name is optional here: invited users join an existing organization instead. */
export const signUpSchema = z.object({
  name: z.string().trim().min(1, "Your name is required").max(80, "Name must be 80 characters or fewer"),
  organizationName: z.string().trim().max(120, "Business name must be 120 characters or fewer").default(""),
  email,
  password: z
    .string()
    .min(10, "Password must be at least 10 characters")
    .max(200, "Password must be 200 characters or fewer"),
});

export const signInSchema = z.object({
  email,
  password: z.string().min(1, "Password is required").max(200),
});

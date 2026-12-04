import { z } from "zod";

const serverEnvSchema = z.object({
  DATABASE_URL: z.url({ message: "DATABASE_URL must be a valid connection URL" }),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | undefined;

/**
 * Validated server-only environment. Parsed lazily so that importing modules
 * during `next build` does not fail when runtime secrets are absent.
 */
export function getEnv(): ServerEnv {
  if (!cached) {
    const parsed = serverEnvSchema.safeParse(process.env);
    if (!parsed.success) {
      const missing = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
      throw new Error(`Invalid environment configuration: ${missing}`);
    }
    cached = parsed.data;
  }
  return cached;
}

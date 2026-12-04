import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getEnv } from "@/lib/env";
import * as schema from "./schema";

export type Db = PostgresJsDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { ovriktaDb?: Db };

/**
 * Lazily-created, process-wide Drizzle client. The cached instance survives
 * hot reloads in development so we do not leak connection pools.
 */
export function getDb(): Db {
  if (!globalForDb.ovriktaDb) {
    const client = postgres(getEnv().DATABASE_URL, { max: 10, prepare: false });
    globalForDb.ovriktaDb = drizzle(client, { schema });
  }
  return globalForDb.ovriktaDb;
}

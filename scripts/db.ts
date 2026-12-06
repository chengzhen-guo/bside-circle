import type { Db } from "@/src/db/types";

/** Script-side DB access without the `server-only` guard. */
export async function getDbForScripts(): Promise<Db> {
  if (process.env.DATABASE_URL) {
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const { Pool } = await import("pg");
    const schema = await import("@/src/db/schema");
    return drizzle(new Pool({ connectionString: process.env.DATABASE_URL }), { schema }) as unknown as Db;
  }
  const { createPgliteDb } = await import("@/src/db/pglite");
  return createPgliteDb(process.env.PGLITE_DIR ?? ".data/pglite");
}

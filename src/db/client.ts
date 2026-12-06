/**
 * Database client factory.
 * - DATABASE_URL set → node-postgres (production / docker compose)
 * - otherwise        → PGlite embedded Postgres with pgvector (local dev); see ADR-0002
 * Tests create isolated in-memory instances via `createTestDb()` in tests/helpers.
 */
import "server-only";
import type { Db } from "./types";

declare global {
  var __bscDb: Promise<Db> | undefined;
}

async function create(): Promise<Db> {
  const db = await connect();
  const { seedSourcePolicies, seed } = await import("./seed-data");
  // Idempotent: registers known sources (pending unless explicitly approved).
  await seedSourcePolicies(db, { includeMock: process.env.NODE_ENV !== "production" });
  const pw = process.env.SEED_ADMIN_PASSWORD;
  if (process.env.NODE_ENV !== "production" && !process.env.DATABASE_URL && process.env.SEED_DEMO !== "false" && pw && pw.length >= 10) {
    await seed(db, { adminPassword: pw });
  }
  return db;
}

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const { Pool } = await import("pg");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    const pool = new Pool({ connectionString: url, max: 10 });
    const db = drizzle(pool, { schema: (await import("./schema")) });
    if (process.env.DB_AUTO_MIGRATE !== "false") {
      await pool.query("CREATE EXTENSION IF NOT EXISTS vector");
      await migrate(db, { migrationsFolder: "drizzle" });
    }
    return db as unknown as Db;
  }
  const { createPgliteDb } = await import("./pglite");
  return createPgliteDb(process.env.PGLITE_DIR ?? ".data/pglite");
}

export function getDb(): Promise<Db> {
  if (!globalThis.__bscDb) {
    globalThis.__bscDb = create().catch((err) => {
      globalThis.__bscDb = undefined;
      throw err;
    });
  }
  return globalThis.__bscDb;
}

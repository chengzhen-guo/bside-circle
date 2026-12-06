import { createPgliteDb } from "@/src/db/pglite";
import { register } from "@/src/domain/auth";
import { resolveSession, createSession } from "@/src/domain/auth";
import type { Actor } from "@/src/domain/actor";
import type { Db } from "@/src/db/types";
import { users } from "@/src/db/schema";
import { eq } from "drizzle-orm";
import { resetRateLimits } from "@/src/lib/rate-limit";

/** Fresh in-memory Postgres (PGlite + pgvector) with all migrations applied. */
export async function createTestDb(): Promise<Db> {
  resetRateLimits();
  return createPgliteDb(undefined);
}

let n = 0;
export async function makeUser(db: Db, role: "user" | "moderator" | "admin" = "user"): Promise<Actor> {
  n++;
  const handle = `test_${role}_${n}_${Math.random().toString(36).slice(2, 6)}`;
  const id = await register(db, {
    email: `${handle}@example.invalid`,
    password: "correct-horse-battery",
    handle,
    displayName: handle,
    consent: true,
  });
  if (role !== "user") await db.update(users).set({ role }).where(eq(users.id, id));
  const { token } = await createSession(db, id);
  return (await resolveSession(db, token))!;
}

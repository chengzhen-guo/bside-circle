import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/src/db/types";
import { createTestDb } from "../helpers/db";
import { login, logout, register, resolveSession } from "@/src/domain/auth";
import { sessions } from "@/src/db/schema";

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
});

describe("auth", () => {
  const input = { email: "A@Example.invalid", password: "correct-horse-battery", handle: "alice_1", displayName: "Alice", consent: true as const };

  it("registers, logs in, resolves and logs out", async () => {
    await register(db, input);
    const { token } = await login(db, "a@example.invalid", input.password);
    const actor = await resolveSession(db, token);
    expect(actor?.handle).toBe("alice_1");
    const stored = await db.select().from(sessions);
    expect(stored[0].tokenHash).not.toBe(token); // only the hash is stored
    await logout(db, token);
    expect(await resolveSession(db, token)).toBeNull();
  });

  it("rejects duplicates, bad passwords and missing consent", async () => {
    await register(db, input);
    await expect(register(db, input)).rejects.toMatchObject({ code: "conflict" });
    await expect(login(db, input.email, "wrong-password-123")).rejects.toMatchObject({ code: "unauthenticated" });
    await expect(register(db, { ...input, email: "b@example.invalid", handle: "b_2", consent: false as unknown as true })).rejects.toThrow();
  });

  it("rate-limits repeated login attempts", async () => {
    await register(db, input);
    for (let i = 0; i < 10; i++) await login(db, input.email, "nope-nope-nope", "ip-1").catch(() => {});
    await expect(login(db, input.email, input.password, "ip-1")).rejects.toMatchObject({ code: "rate_limited" });
  });
});

import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/src/db/types";
import { profiles, sessions, users } from "@/src/db/schema";
import { AppError } from "@/src/lib/errors";
import { hashPassword, verifyPassword } from "@/src/lib/password";
import { rateLimit } from "@/src/lib/rate-limit";
import type { Actor } from "./actor";

export const SESSION_TTL_MS = 30 * 24 * 3600 * 1000;

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(10).max(200),
  handle: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_]{3,24}$/),
  displayName: z.string().trim().min(1).max(40),
  locale: z.enum(["zh-CN", "en-CA"]).default("zh-CN"),
  consent: z.literal(true),
});

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export async function register(db: Db, input: z.input<typeof registerSchema>) {
  const data = registerSchema.parse(input);
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, data.email))
    .limit(1);
  const handleTaken = await db
    .select({ id: profiles.userId })
    .from(profiles)
    .where(eq(profiles.handle, data.handle))
    .limit(1);
  if (existing.length || handleTaken.length) throw new AppError("conflict", "email_or_handle_taken");

  const passwordHash = await hashPassword(data.password);
  const [user] = await db
    .insert(users)
    .values({ email: data.email, passwordHash, locale: data.locale })
    .returning({ id: users.id });
  await db.insert(profiles).values({
    userId: user.id,
    handle: data.handle,
    displayName: data.displayName,
  });
  return user.id;
}

export async function login(db: Db, email: string, password: string, clientKey = "global") {
  if (!rateLimit(`login:${clientKey}`, 10, 10 * 60_000)) throw new AppError("rate_limited");
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, email.trim().toLowerCase()))
    .limit(1);
  // Always run a hash to keep timing similar for unknown emails.
  const ok = user
    ? await verifyPassword(password, user.passwordHash)
    : (await verifyPassword(password, "scrypt$AAAA$AAAA"), false);
  if (!user || !ok) throw new AppError("unauthenticated", "invalid_credentials");
  if (user.status === "banned" || user.status === "deleted") throw new AppError("forbidden", "account_restricted");
  return createSession(db, user.id);
}

export async function createSession(db: Db, userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db.insert(sessions).values({ userId, tokenHash: hashToken(token), expiresAt });
  return { token, expiresAt };
}

export async function logout(db: Db, token: string) {
  await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
}

export async function resolveSession(db: Db, token: string | undefined): Promise<Actor | null> {
  if (!token) return null;
  const rows = await db
    .select({
      id: users.id,
      role: users.role,
      status: users.status,
      locale: users.locale,
      handle: profiles.handle,
      displayName: profiles.displayName,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(profiles, eq(profiles.userId, users.id))
    .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  const row = rows[0];
  if (!row || row.status === "banned" || row.status === "deleted") return null;
  return row;
}

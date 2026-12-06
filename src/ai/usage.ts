/**
 * Cost caps and the `model_usage` ledger (ADR-0006 update).
 *
 * Every real model call goes through `guardedModelCall`:
 *   1. read today's spend (America/Toronto day) from `model_usage`, globally and per user;
 *   2. if the call could push either over its cap → skip the model, record `budget_exceeded`;
 *   3. otherwise call, validate, and record `ok` / `timeout` / `error` / `fallback`.
 * Any non-ok outcome returns `{ ok: false }` and the caller keeps its deterministic result.
 */
import { and, eq, gte, isNull, sql } from "drizzle-orm";
import type { Db } from "@/src/db/types";
import { modelUsage } from "@/src/db/schema";
import { torontoDayStart } from "@/src/lib/time";
import { ModelError, estimateMaxCostMicros, DEFAULT_MODEL } from "./adapters/anthropic";
import type { ModelAdapter, ModelRequest } from "./model";

export type UsageStatus = "ok" | "error" | "timeout" | "budget_exceeded" | "fallback";
export type ModelPurpose = "intent" | "draft_polish";

const DEFAULT_GLOBAL_MICROS = 5_000_000; // $5 / day
const DEFAULT_USER_MICROS = 200_000; // $0.20 / user / day

function envInt(name: string, fallback: number): number {
  const v = process.env[name];
  if (v === undefined || v.trim() === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

export function budgetLimits() {
  return {
    globalMicros: envInt("MODEL_DAILY_BUDGET_MICROS", DEFAULT_GLOBAL_MICROS),
    userMicros: envInt("MODEL_USER_DAILY_BUDGET_MICROS", DEFAULT_USER_MICROS),
  };
}

/** Today's spend. Anonymous callers (userId null) share one bucket checked against the per-user cap. */
export async function spentToday(db: Db, userId: string | null, now = new Date()) {
  const since = torontoDayStart(now, 0);
  const sum = sql<number>`coalesce(sum(${modelUsage.costMicros}), 0)`.mapWith(Number);
  const [g] = await db.select({ total: sum }).from(modelUsage).where(gte(modelUsage.createdAt, since));
  const [u] = await db
    .select({ total: sum })
    .from(modelUsage)
    .where(and(gte(modelUsage.createdAt, since), userId ? eq(modelUsage.userId, userId) : isNull(modelUsage.userId)));
  return { global: g?.total ?? 0, user: u?.total ?? 0 };
}

export async function recordUsage(
  db: Db,
  row: {
    userId: string | null;
    adapter: string;
    model: string;
    purpose: ModelPurpose;
    status: UsageStatus;
    inputTokens?: number;
    outputTokens?: number;
    costMicros?: number;
  },
) {
  await db.insert(modelUsage).values({
    userId: row.userId,
    adapter: row.adapter,
    model: row.model,
    purpose: row.purpose,
    status: row.status,
    inputTokens: row.inputTokens ?? 0,
    outputTokens: row.outputTokens ?? 0,
    costMicros: row.costMicros ?? 0,
  });
}

export type GuardedResult<T> = { ok: true; value: T } | { ok: false; status: Exclude<UsageStatus, "ok"> };

export interface GuardedCall<T> {
  db: Db;
  userId: string | null;
  purpose: ModelPurpose;
  adapter: ModelAdapter;
  req: ModelRequest;
  /** Turn model text into a value, or return null / throw to reject it (→ `fallback`). */
  accept: (text: string, res: { costMicros: number; inputTokens?: number; outputTokens?: number }) => T | null;
  now?: Date;
}

function modelOf(adapter: ModelAdapter): string {
  return (adapter as { model?: string }).model ?? DEFAULT_MODEL;
}

export async function guardedModelCall<T>(c: GuardedCall<T>): Promise<GuardedResult<T>> {
  const model = modelOf(c.adapter);
  const base = { userId: c.userId, adapter: c.adapter.id, model, purpose: c.purpose };
  const limits = budgetLimits();
  const spent = await spentToday(c.db, c.userId, c.now);
  const est = estimateMaxCostMicros(model, c.req);
  if (spent.global + est > limits.globalMicros || spent.user + est > limits.userMicros) {
    await recordUsage(c.db, { ...base, status: "budget_exceeded" });
    return { ok: false, status: "budget_exceeded" };
  }

  let res;
  try {
    res = await c.adapter.complete(c.req);
  } catch (e) {
    const err = e instanceof ModelError ? e : undefined;
    const status: Exclude<UsageStatus, "ok"> =
      err?.kind === "timeout" ? "timeout" : err?.usage ? "fallback" : "error";
    await recordUsage(c.db, { ...base, status, ...(err?.usage ?? {}) });
    return { ok: false, status };
  }

  const usage = { inputTokens: res.inputTokens ?? 0, outputTokens: res.outputTokens ?? 0, costMicros: res.costMicros };
  let value: T | null = null;
  try {
    value = c.accept(res.text, res);
  } catch {
    value = null;
  }
  if (value === null) {
    await recordUsage(c.db, { ...base, model: res.model ?? model, status: "fallback", ...usage });
    return { ok: false, status: "fallback" };
  }
  await recordUsage(c.db, { ...base, model: res.model ?? model, status: "ok", ...usage });
  return { ok: true, value };
}

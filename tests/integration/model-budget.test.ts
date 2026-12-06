/**
 * Real-model adapter behind FEATURE_REAL_MODEL: budget caps, ledger, fallbacks.
 * `fetch` is always stubbed — no network calls.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/src/db/types";
import { createTestDb, makeUser } from "../helpers/db";
import { modelUsage } from "@/src/db/schema";
import { seedSourcePolicies } from "@/src/db/seed-data";
import { ConnectorGateway } from "@/src/connectors/gateway";
import { AnthropicAdapter } from "@/src/ai/adapters/anthropic";
import { discover } from "@/src/ai/discover";
import { draftInvitation } from "@/src/ai/draft";
import { enhanceIntent } from "@/src/ai/enhance";
import { parseIntent } from "@/src/ai/intent";
import { guardedModelCall, recordUsage } from "@/src/ai/usage";

const WED = new Date("2026-12-02T20:00:00Z");
const KEY = "test-key-not-real";

function okResponse(text: string, usage = { input_tokens: 200, output_tokens: 40 }) {
  return new Response(JSON.stringify({ model: "claude-opus-5-5", stop_reason: "end_turn", content: [{ type: "text", text }], usage }), { status: 200 });
}

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
  await seedSourcePolicies(db);
  vi.stubEnv("FEATURE_REAL_MODEL", "true");
  vi.stubEnv("ANTHROPIC_API_KEY", KEY);
  vi.stubEnv("MODEL_DAILY_BUDGET_MICROS", "1000000");
  vi.stubEnv("MODEL_USER_DAILY_BUDGET_MICROS", "100000");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const ledger = () => db.select().from(modelUsage);
const adapter = () => new AnthropicAdapter({ apiKey: KEY });

describe("budget caps", () => {
  it("global budget exceeded → no fetch, budget_exceeded row, rule intent kept", async () => {
    await recordUsage(db, { userId: null, adapter: "anthropic", model: "claude-opus-5-5", purpose: "intent", status: "ok", costMicros: 1_000_000 });
    const fetchMock = vi.fn(async () => okResponse('{"areaId":"markham"}'));
    vi.stubGlobal("fetch", fetchMock);
    const u = await makeUser(db);
    const rule = parseIntent("想找人玩", WED, "zh-CN");
    const out = await enhanceIntent("想找人玩", rule, { db, adapter: adapter(), userId: u.id, now: WED });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(out).toEqual(rule);
    const rows = await ledger();
    expect(rows.filter((r) => r.status === "budget_exceeded")).toHaveLength(1);
    expect(rows.find((r) => r.status === "budget_exceeded")?.userId).toBe(u.id);
  });

  it("per-user cap applies to one user only", async () => {
    const heavy = await makeUser(db);
    const light = await makeUser(db);
    await recordUsage(db, { userId: heavy.id, adapter: "anthropic", model: "claude-opus-5-5", purpose: "intent", status: "ok", costMicros: 100_000 });
    const fetchMock = vi.fn(async () => okResponse('{"interests":["tea"]}'));
    vi.stubGlobal("fetch", fetchMock);
    const rule = parseIntent("想找人玩", WED, "zh-CN");
    const a = await enhanceIntent("想找人玩", rule, { db, adapter: adapter(), userId: heavy.id, now: WED });
    expect(a.interests).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
    const b = await enhanceIntent("想找人玩", rule, { db, adapter: adapter(), userId: light.id, now: WED });
    expect(b.interests).toEqual(["tea"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const ok = (await ledger()).find((r) => r.status === "ok" && r.userId === light.id);
    expect(ok).toMatchObject({ inputTokens: 200, outputTokens: 40, costMicros: 200 * 4 + 40 * 20, purpose: "intent", model: "claude-opus-5-5" });
  });
});

describe("ledger statuses", () => {
  it("timeout → fallback to rule intent and a timeout row", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((_u: string, init: RequestInit) => new Promise((_, rej) => init.signal!.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError"))))),
    );
    const rule = parseIntent("想找人玩", WED, "zh-CN");
    const out = await enhanceIntent("想找人玩", rule, { db, adapter: adapter(), userId: null, now: WED, timeoutMs: 20 });
    expect(out).toEqual(rule);
    expect((await ledger()).map((r) => r.status)).toEqual(["timeout"]);
  });

  it("HTTP error → error row", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("overloaded", { status: 529 })));
    const res = await guardedModelCall({
      db, userId: null, purpose: "intent", adapter: adapter(),
      req: { system: "s", user: "u", maxOutputTokens: 10, timeoutMs: 1000 },
      accept: (t) => t,
    });
    expect(res).toEqual({ ok: false, status: "error" });
    expect((await ledger()).map((r) => r.status)).toEqual(["error"]);
  });

  it("schema-invalid structured output → fallback row with billed tokens", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => okResponse('{"results":[{"title":"Invented event"}]}')));
    const rule = parseIntent("想找人玩", WED, "zh-CN");
    const out = await enhanceIntent("想找人玩", rule, { db, adapter: adapter(), userId: null, now: WED });
    expect(out).toEqual(rule);
    const rows = await ledger();
    expect(rows.map((r) => r.status)).toEqual(["fallback"]);
    expect(rows[0].costMicros).toBeGreaterThan(0);
  });
});

describe("discover() with FEATURE_REAL_MODEL", () => {
  it("enhances intent from whitelisted values but results still come only from retrieval", async () => {
    const fetchMock = vi.fn(async () => okResponse('{"areaId":"markham","interests":["boardgames","casino"],"timeLabel":"this_weekend"}'));
    vi.stubGlobal("fetch", fetchMock);
    const gateway = new ConnectorGateway(db, [], { enabled: false, now: () => WED });
    const res = await discover(db, null, { text: "周末想找人玩点啥", locale: "zh-CN" }, { now: WED, gateway, log: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.system).not.toContain("周末想找人玩点啥"); // user text only in the user turn
    expect(body.messages[0].content[0].text).toContain("周末想找人玩点啥");
    expect(res.intent.area?.id).toBe("markham");
    expect(res.intent.interests.map((i) => i.id)).toEqual(["boardgames"]);
    expect(res.intent.time?.label).toBe("this_weekend"); // rule value (周末) kept
    expect(res.native).toEqual([]);
    expect(res.external).toEqual([]);
    expect(res.zeroResult).toBe(true);
  });

  it("flag off → mock adapter, no fetch, no ledger rows", async () => {
    vi.stubEnv("FEATURE_REAL_MODEL", "false");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const gateway = new ConnectorGateway(db, [], { enabled: false, now: () => WED });
    await discover(db, null, { text: "万锦桌游", locale: "zh-CN" }, { now: WED, gateway, log: false });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await ledger()).toEqual([]);
  });
});

describe("draft polish guard", () => {
  it("rejects model output that injects contact info and keeps the template", async () => {
    const template = await draftInvitation("这周末万锦喝茶", "zh-CN", WED); // no db → no model call
    vi.stubGlobal("fetch", vi.fn(async () => okResponse(`${template.body}\n有兴趣加微信：tea_lover88 或致电 416-555-0199`)));
    const u = await makeUser(db);
    const d = await draftInvitation("这周末万锦喝茶", "zh-CN", WED, { db, userId: u.id });
    expect(d.body).toBe(template.body);
    expect(d.requiresConfirmation).toBe(true);
    expect((await ledger()).map((r) => r.status)).toEqual(["fallback"]);
  });

  it("accepts a clean tone polish", async () => {
    const template = await draftInvitation("这周末万锦喝茶", "zh-CN", WED);
    const polished = template.body.replace("轻松交流", "轻松聊聊天");
    vi.stubGlobal("fetch", vi.fn(async () => okResponse(polished)));
    const d = await draftInvitation("这周末万锦喝茶", "zh-CN", WED, { db, userId: null });
    expect(d.body).toBe(polished);
    expect((await ledger()).map((r) => r.status)).toEqual(["ok"]);
  });

  it("without a db the real model is never called (budget cannot be enforced)", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await draftInvitation("这周末万锦喝茶", "zh-CN", WED);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { AnthropicAdapter, ModelError, costMicros, parseStructured } from "@/src/ai/adapters/anthropic";
import { getModelAdapter } from "@/src/ai/model";
import { EnhancementSchema, ENHANCEMENT_JSON_SCHEMA, mergeEnhancement } from "@/src/ai/enhance";
import { acceptPolish } from "@/src/ai/draft";
import { parseIntent } from "@/src/ai/intent";

const WED = new Date("2026-12-02T20:00:00Z");
const KEY = "test-key-not-real";

function okResponse(text: string, usage = { input_tokens: 100, output_tokens: 50 }) {
  return new Response(
    JSON.stringify({ model: "claude-opus-5-5", stop_reason: "end_turn", content: [{ type: "thinking", thinking: "" }, { type: "text", text }], usage }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("AnthropicAdapter", () => {
  it("sends the documented request shape and computes cost", async () => {
    const fetchMock = vi.fn(async () => okResponse('{"areaId":"markham"}'));
    vi.stubGlobal("fetch", fetchMock);
    const a = new AnthropicAdapter({ apiKey: KEY });
    const res = await a.complete({
      system: "SYS",
      user: "user text",
      data: "third party",
      maxOutputTokens: 321,
      timeoutMs: 1000,
      jsonSchema: ENHANCEMENT_JSON_SCHEMA,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    const headers = init.headers as Record<string, string>;
    expect(headers["x-api-key"]).toBe(KEY);
    expect(headers["anthropic-version"]).toBeTruthy();
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe("claude-opus-5-5");
    expect(body.max_tokens).toBe(321);
    expect(body.system).toBe("SYS"); // third-party data never goes into system
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0].role).toBe("user");
    expect(body.messages[0].content[0].text).toBe("user text");
    expect(body.messages[0].content[1].text).toContain("third party");
    expect(body.output_config.format).toEqual({ type: "json_schema", schema: ENHANCEMENT_JSON_SCHEMA });
    expect(body.tools).toBeUndefined();
    expect(body.tool_choice).toBeUndefined();
    expect(res.text).toBe('{"areaId":"markham"}');
    expect(res.inputTokens).toBe(100);
    expect(res.outputTokens).toBe(50);
    expect(res.costMicros).toBe(100 * 4 + 50 * 20);
  });

  it("uses CIRCLE_MODEL and prices unknown models at the highest rate", () => {
    expect(new AnthropicAdapter({ apiKey: KEY, model: "claude-sonnet-5-5" }).model).toBe("claude-sonnet-5-5");
    expect(costMicros("some-unknown-model", 1000, 1000)).toBeGreaterThan(costMicros("claude-opus-5-5", 1000, 1000));
  });

  it("aborts on timeout with a ModelError(timeout)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_, rej) => init.signal!.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")))),
      ),
    );
    const a = new AnthropicAdapter({ apiKey: KEY });
    await expect(a.complete({ system: "s", user: "u", maxOutputTokens: 10, timeoutMs: 20 })).rejects.toMatchObject({ kind: "timeout" });
  });

  it("does not leak the key or the response body in HTTP errors", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(`bad key ${KEY}`, { status: 401 })));
    const a = new AnthropicAdapter({ apiKey: KEY });
    const err = await a.complete({ system: "s", user: "u", maxOutputTokens: 10, timeoutMs: 1000 }).catch((e) => e);
    expect(err).toBeInstanceOf(ModelError);
    expect(err.kind).toBe("http");
    expect(String(err.message)).not.toContain(KEY);
  });

  it("treats refusals as errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ stop_reason: "refusal", content: [], usage: { input_tokens: 5, output_tokens: 0 } }), { status: 200 })),
    );
    await expect(new AnthropicAdapter({ apiKey: KEY }).complete({ system: "s", user: "u", maxOutputTokens: 10, timeoutMs: 1000 })).rejects.toMatchObject({ kind: "refusal" });
  });
});

describe("structured output validation", () => {
  const res = (text: string) => ({ text, adapter: "anthropic", costMicros: 1 });
  it("accepts valid structured output", () => {
    expect(parseStructured(res('{"interests":["tea"]}'), EnhancementSchema)).toEqual({ interests: ["tea"] });
  });
  it("rejects non-JSON and schema mismatches", () => {
    expect(() => parseStructured(res("sure! markham"), EnhancementSchema)).toThrow(ModelError);
    expect(() => parseStructured(res('{"interests":"tea"}'), EnhancementSchema)).toThrow(ModelError);
    expect(() => parseStructured(res('{"areaId":"markham","results":[{"title":"Fake event"}]}'), EnhancementSchema)).toThrow(ModelError);
  });
});

describe("getModelAdapter", () => {
  it("returns the mock unless the flag is on AND a key is present", () => {
    vi.stubEnv("FEATURE_REAL_MODEL", "false");
    vi.stubEnv("ANTHROPIC_API_KEY", KEY);
    expect(getModelAdapter().id).toBe("mock");
    vi.stubEnv("FEATURE_REAL_MODEL", "true");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(getModelAdapter().id).toBe("mock");
    vi.stubEnv("ANTHROPIC_API_KEY", KEY);
    vi.stubEnv("CIRCLE_MODEL", "claude-sonnet-5-5");
    const a = getModelAdapter() as AnthropicAdapter;
    expect(a.id).toBe("anthropic");
    expect(a.model).toBe("claude-sonnet-5-5");
  });
});

describe("mergeEnhancement (enum whitelisting)", () => {
  it("drops values outside the known vocabularies", () => {
    const rule = parseIntent("有什么好玩的", WED, "zh-CN");
    const m = mergeEnhancement(rule, { areaId: "new-york", interests: ["tea", "casino", "escort"], timeLabel: "yesterday", channel: "ads" }, WED);
    expect(m.area).toBeUndefined();
    expect(m.interests).toEqual(["tea"]);
    expect(m.time).toBeUndefined();
    expect(m.channel).toBeUndefined();
    expect(m.expansions).toContain("喝茶");
  });
  it("fills gaps from the model, computing time windows deterministically", () => {
    const rule = parseIntent("想找人玩", WED, "zh-CN");
    const m = mergeEnhancement(rule, { areaId: "markham", interests: ["boardgames"], timeLabel: "this_weekend", channel: "companions" }, WED);
    expect(m.area?.id).toBe("markham");
    expect(m.interests).toEqual(["boardgames"]);
    expect(m.time?.label).toBe("this_weekend");
    expect(m.time?.from.toISOString()).toBe("2026-12-05T05:00:00.000Z");
    expect(m.channel).toBe("companions");
  });
  it("keeps rule values when present", () => {
    const rule = parseIntent("这周末万锦喝茶", WED, "zh-CN");
    const m = mergeEnhancement(rule, { areaId: "mississauga", interests: ["hiking"], timeLabel: "tomorrow" }, WED);
    expect(m.area?.id).toBe("markham");
    expect(m.interests).toEqual(["tea"]);
    expect(m.time?.label).toBe("this_weekend");
  });
});

describe("acceptPolish guard", () => {
  const original = "想这周末在万锦附近找几位朋友一起喝茶，轻松交流，非商业活动。\n· 时间：（请填写具体时间）";
  it("accepts a tone-only rewrite", () => {
    const out = "这周末想在万锦附近约几位朋友一起喝茶聊天，轻松随意，非商业活动～\n· 时间：（请填写具体时间）";
    expect(acceptPolish(original, out)).toBe(out);
  });
  it.each([
    ["phone", `${original}\n电话 416-555-0199`],
    ["email", `${original}\n联系 someone@example.com`],
    ["wechat", `${original}\n微信：abc12345`],
    ["url", `${original}\n详情见 https://example.com/x`],
    ["price", `${original}\n每人 $30`],
    ["address", `${original}\n地点 123 Main Street`],
  ])("rejects injected %s", (_label, out) => {
    expect(acceptPolish(original, out)).toBeNull();
  });
  it("rejects empty or wildly different lengths", () => {
    expect(acceptPolish(original, "")).toBeNull();
    expect(acceptPolish(original, original.repeat(5))).toBeNull();
  });
});

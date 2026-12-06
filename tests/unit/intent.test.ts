import { describe, expect, it } from "vitest";
import { parseIntent } from "@/src/ai/intent";

// Wednesday 2026-12-02 15:00 Toronto (20:00 UTC)
const WED = new Date("2026-12-02T20:00:00Z");

describe("intent parser", () => {
  it("parses the canonical Chinese query", () => {
    const i = parseIntent("这周末万锦有没有喝茶或桌游的活动？", WED, "zh-CN");
    expect(i.area?.id).toBe("markham");
    expect(i.interests).toEqual(expect.arrayContaining(["tea", "boardgames"]));
    expect(i.time?.label).toBe("this_weekend");
    // Saturday 2026-12-05 00:00 Toronto = 05:00 UTC
    expect(i.time?.from.toISOString()).toBe("2026-12-05T05:00:00.000Z");
    expect(i.time?.to.toISOString()).toBe("2026-12-07T04:59:59.999Z");
  });
  it("parses English queries and companion cues", () => {
    const i = parseIntent("Anyone up for badminton in North York tomorrow?", WED, "en-CA");
    expect(i.area?.id).toBe("north-york");
    expect(i.interests).toContain("badminton");
    expect(i.time?.label).toBe("tomorrow");
    expect(i.wantsCompanions).toBe(true);
  });
  it("on Sunday, 'this weekend' covers today through next Sunday", () => {
    const SUN = new Date("2026-12-06T15:00:00Z"); // Sun 10:00 Toronto
    const i = parseIntent("this weekend tea", SUN, "en-CA");
    expect(i.time?.from).toEqual(SUN);
    expect(i.time?.to.toISOString()).toBe("2026-12-14T04:59:59.999Z");
    expect(parseIntent("下周末", SUN, "zh-CN").time?.from.toISOString()).toBe("2026-12-19T05:00:00.000Z");
  });
  it("leaves fields empty when nothing matches", () => {
    const i = parseIntent("hello", WED, "en-CA");
    expect(i.area).toBeUndefined();
    expect(i.time).toBeUndefined();
    expect(i.interests).toEqual([]);
  });
});

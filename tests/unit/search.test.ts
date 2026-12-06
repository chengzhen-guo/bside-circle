import { describe, expect, it } from "vitest";
import { tokenize, keywordScore } from "@/src/search/tokenize";
import { HashingEmbedder, cosine } from "@/src/search/embedding";
import { areaAffinity } from "@/src/lib/geo";

describe("search primitives", () => {
  it("tokenizes mixed CJK/Latin", () => {
    expect(tokenize("万锦桌游 Board games")).toEqual(expect.arrayContaining(["万锦", "桌游", "board", "games"]));
  });
  it("keyword score is the fraction of query tokens matched", () => {
    expect(keywordScore(["桌游", "喝茶"], "周末桌游")).toBe(0.5);
  });
  it("hashing embedder is deterministic and similarity-preserving", async () => {
    const e = new HashingEmbedder();
    const a = await e.embed("周末万锦桌游喝茶");
    const b = await e.embed("万锦桌游");
    const c = await e.embed("photography downtown");
    expect(await e.embed("周末万锦桌游喝茶")).toEqual(a);
    expect(cosine(a, b)).toBeGreaterThan(cosine(a, c));
  });
  it("area affinity prefers same area then same region", () => {
    expect(areaAffinity("markham", "markham")).toBe(1);
    expect(areaAffinity("markham", "richmond-hill")).toBe(0.6);
    expect(areaAffinity("markham", "mississauga")).toBe(0.2);
  });
});

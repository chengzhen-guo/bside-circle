import { describe, expect, it } from "vitest";
import { checkContent } from "@/src/safety/policy";

describe("content policy check", () => {
  it("allows ordinary community posts", () => {
    expect(checkContent("周六万锦桌游", "新手欢迎，AA 茶水").decision).toBe("allow");
    expect(checkContent("Badminton doubles", "Court costs split evenly").decision).toBe("allow");
  });
  it("holds contact details and precise addresses for review", () => {
    expect(checkContent("call me 416-555-0199").signals).toContain("contact_info");
    expect(checkContent("加微信 wx: abc_12345").signals).toContain("contact_info");
    expect(checkContent("meet at 123 Main Street").signals).toContain("precise_address");
  });
  it("flags price lists and solicitation", () => {
    const r = checkContent("价目表 $80/小时，私信加我预约");
    expect(r.decision).toBe("review");
    expect(r.signals).toEqual(expect.arrayContaining(["price_list"]));
  });
  it("marks illegal transaction / minor risk as urgent", () => {
    expect(checkContent("出售假证").priority).toBe("urgent");
  });
});

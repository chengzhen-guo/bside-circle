/**
 * P1 creator-authorized import lifecycle + source removal requests (ADR-0011).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import type { Db } from "@/src/db/types";
import { createTestDb, makeUser } from "../helpers/db";
import { getPost, listFeed } from "@/src/domain/posts";
import { searchPosts } from "@/src/search/native";
import { discover } from "@/src/ai/discover";
import { ConnectorGateway } from "@/src/connectors/gateway";
import { seedSourcePolicies } from "@/src/db/seed-data";
import {
  IMPORT_CONSENT_VERSION,
  detectPlatform,
  importProvenance,
  listMyImports,
  publishImport,
  suggestImport,
  validateImportUrl,
  withdrawImport,
} from "@/src/connectors/creator-import";
import {
  createRemovalRequest,
  listOpenRemovalRequests,
  resolveRemovalRequest,
} from "@/src/connectors/source-removal";
import { auditLogs, creatorImports, externalResults, posts, sourcePolicies } from "@/src/db/schema";
import { AppError } from "@/src/lib/errors";

const WED = new Date("2026-12-02T20:00:00Z");
const NOTE = "https://www.xiaohongshu.com/explore/abc123";
const TEXT = "周六在万锦组织桌游和喝茶，新手欢迎，一起来玩狼人杀";

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
  await seedSourcePolicies(db);
});
afterEach(() => vi.restoreAllMocks());

async function importOne(user: Awaited<ReturnType<typeof makeUser>>) {
  const s = await suggestImport({ url: NOTE, text: TEXT, locale: "zh-CN" }, WED);
  return publishImport(db, user, {
    url: s.url,
    consent: true,
    consentVersion: IMPORT_CONSENT_VERSION,
    channel: s.channel,
    title: s.title,
    body: s.body,
    city: s.city,
    tags: s.tags,
  });
}

describe("URL validation (never fetched)", () => {
  it("rejects http, private hosts, javascript: and credentials", () => {
    for (const bad of [
      "http://www.xiaohongshu.com/explore/1",
      "https://localhost/x",
      "https://127.0.0.1/x",
      "https://192.168.1.5/x",
      "https://10.0.0.1/x",
      "javascript:alert(1)",
      "https://user:pw@xiaohongshu.com/x",
      "not a url",
    ]) {
      expect(() => validateImportUrl(bad), bad).toThrow(AppError);
    }
  });

  it("detects platforms by hostname", () => {
    expect(detectPlatform("https://www.xiaohongshu.com/explore/1")).toBe("xiaohongshu");
    expect(detectPlatform("https://xhslink.com/abc")).toBe("xiaohongshu");
    expect(detectPlatform("https://www.instagram.com/p/1")).toBe("instagram");
    expect(detectPlatform("https://mp.weixin.qq.com/s/abc")).toBe("wechat");
    expect(detectPlatform("https://example.com/post")).toBe("other");
    expect(detectPlatform("https://xiaohongshu.com.evil.example/x")).toBe("other");
  });

  it("suggest + publish make no network request", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const u = await makeUser(db);
    await importOne(u);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("AI-assisted suggestion", () => {
  it("suggests channel, tags, coarse area and summary without publishing", async () => {
    const before = (await db.select().from(posts)).length;
    const s = await suggestImport({ url: NOTE, text: TEXT, locale: "zh-CN" }, WED);
    expect(s.platform).toBe("xiaohongshu");
    expect(s.channel).toBe("companions");
    expect(s.city).toBe("markham");
    expect(s.tags).toEqual(expect.arrayContaining(["桌游", "喝茶"]));
    expect(s.summary.length).toBeGreaterThan(0);
    expect((await db.select().from(posts)).length).toBe(before);
  });
});

describe("publish requires explicit consent", () => {
  it("rejects missing consent or wrong consent version", async () => {
    const u = await makeUser(db);
    const base = { url: NOTE, channel: "lifestyle" as const, title: "我的笔记", body: TEXT };
    await expect(
      publishImport(db, u, { ...base, consent: false as unknown as true, consentVersion: IMPORT_CONSENT_VERSION }),
    ).rejects.toThrow(/consent_required/);
    await expect(publishImport(db, u, { ...base, consent: true, consentVersion: "old" as never })).rejects.toThrow(AppError);
    await expect(publishImport(db, null, { ...base, consent: true, consentVersion: IMPORT_CONSENT_VERSION })).rejects.toThrow(AppError);
    expect((await db.select().from(creatorImports)).length).toBe(0);
  });

  it("published import is a native post with origin creator_import, searchable, with provenance", async () => {
    const u = await makeUser(db);
    const { post, import: imp } = await importOne(u);
    expect(post.origin).toBe("creator_import");
    expect(post.status).toBe("active");
    expect(imp.consentVersion).toBe(IMPORT_CONSENT_VERSION);
    expect(imp.platform).toBe("xiaohongshu");
    const [row] = await db.select().from(posts).where(eq(posts.id, post.id));
    expect(row.originalUrl).toBe(NOTE);

    const hits = await searchPosts(db, null, { text: "万锦 桌游" });
    const hit = hits.find((h) => h.id === post.id);
    expect(hit?.origin).toBe("creator_import");
    expect(await importProvenance(db, post.id)).toEqual({ originalUrl: NOTE, platform: "xiaohongshu" });
    const logs = await db.select().from(auditLogs).where(eq(auditLogs.action, "import.publish"));
    expect(logs.length).toBe(1);
  });
});

describe("withdrawal / deletion sync", () => {
  it("removes the post from feed, search, AI retrieval and the detail page", async () => {
    const u = await makeUser(db);
    const { post, import: imp } = await importOne(u);
    const gw = new ConnectorGateway(db, [], { enabled: false, now: () => WED });
    const ai = () => discover(db, null, { text: "这周末万锦有没有桌游", locale: "zh-CN" }, { now: WED, gateway: gw, log: false });
    expect((await ai()).native.map((c) => c.id)).toContain(post.id);

    await withdrawImport(db, u, imp.id);

    const [row] = await db.select().from(posts).where(eq(posts.id, post.id));
    expect(row.status).toBe("deleted");
    expect(row.embedding).toBeNull();
    const [ci] = await db.select().from(creatorImports).where(eq(creatorImports.id, imp.id));
    expect(ci.status).toBe("withdrawn");
    expect(ci.withdrawnAt).toBeTruthy();

    expect((await listFeed(db, null)).map((p) => p.id)).not.toContain(post.id);
    expect((await searchPosts(db, u, { text: "万锦 桌游" })).map((p) => p.id)).not.toContain(post.id);
    expect((await ai()).native.map((c) => c.id)).not.toContain(post.id);
    await expect(getPost(db, u, post.id)).rejects.toThrow(AppError);
    expect(await importProvenance(db, post.id)).toBeNull();
    expect((await db.select().from(auditLogs).where(eq(auditLogs.action, "import.withdraw"))).length).toBe(1);
    expect((await listMyImports(db, u))[0].status).toBe("withdrawn");
  });

  it("other users (and moderators) cannot withdraw someone else's import", async () => {
    const u = await makeUser(db);
    const other = await makeUser(db);
    const mod = await makeUser(db, "moderator");
    const { post, import: imp } = await importOne(u);
    await expect(withdrawImport(db, other, imp.id)).rejects.toThrow(AppError);
    await expect(withdrawImport(db, mod, imp.id)).rejects.toThrow(AppError);
    expect(await listMyImports(db, other)).toEqual([]);
    const [row] = await db.select().from(posts).where(eq(posts.id, post.id));
    expect(row.status).toBe("active");
  });
});

describe("source removal requests", () => {
  async function cacheRow(externalId: string, url: string) {
    const [p] = await db.select().from(sourcePolicies).where(eq(sourcePolicies.source, "mock-events"));
    await db.insert(externalResults).values({
      source: "mock-events",
      externalId,
      policyId: p.id,
      payload: { source: "mock-events", externalId, originalUrl: url, title: "x" },
      lastVerifiedAt: WED,
      expiresAt: new Date(WED.getTime() + 86_400_000),
    });
  }

  it("public request → moderator 'done' purges matching cache rows; 'rejected' keeps them", async () => {
    await cacheRow("e1", "https://events.example.com/e1");
    await cacheRow("e2", "https://events.example.com/e2");
    const r1 = await createRemovalRequest(db, { source: "mock-events", originalUrl: "https://events.example.com/e1", requesterEmail: "author@example.com" }, "ip-1");
    const r2 = await createRemovalRequest(db, { source: "mock-events", originalUrl: "https://events.example.com/e2" }, "ip-1");
    expect(r1.status).toBe("open");

    const user = await makeUser(db);
    const mod = await makeUser(db, "moderator");
    await expect(listOpenRemovalRequests(db, user)).rejects.toThrow(AppError);
    await expect(resolveRemovalRequest(db, user, r1.id, "done")).rejects.toThrow(AppError);
    expect((await listOpenRemovalRequests(db, mod)).length).toBe(2);

    const done = await resolveRemovalRequest(db, mod, r1.id, "done");
    expect(done.purged).toBe(1);
    expect(done.request.status).toBe("done");
    await resolveRemovalRequest(db, mod, r2.id, "rejected");
    const left = await db.select().from(externalResults);
    expect(left.map((r) => r.externalId)).toEqual(["e2"]);
    await expect(resolveRemovalRequest(db, mod, r1.id, "rejected")).rejects.toThrow(AppError);
    expect((await listOpenRemovalRequests(db, mod)).length).toBe(0);
    const actions = (await db.select().from(auditLogs)).map((l) => l.action);
    expect(actions).toEqual(expect.arrayContaining(["source_removal.request", "source_removal.done", "source_removal.rejected"]));
  });

  it("validates input and rate-limits by client key", async () => {
    await expect(createRemovalRequest(db, { source: "mock-events", originalUrl: "javascript:alert(1)" }, "ip-2")).rejects.toThrow(AppError);
    await expect(createRemovalRequest(db, { source: "mock-events", originalUrl: "https://a.example.com", requesterEmail: "nope" }, "ip-2")).rejects.toThrow();
    for (let i = 0; i < 3; i++) {
      await createRemovalRequest(db, { source: "mock-events", originalUrl: `https://a.example.com/${i}` }, "ip-2");
    }
    await expect(createRemovalRequest(db, { source: "mock-events", originalUrl: "https://a.example.com/x" }, "ip-2")).rejects.toThrow(/rate_limited/);
    await expect(createRemovalRequest(db, { source: "mock-events", originalUrl: "https://a.example.com/y" }, "ip-3")).resolves.toBeTruthy();
  });
});

describe("import record sync on plain post deletion", () => {
  it("deleting an imported post marks the import withdrawn", async () => {
    const { deleteOwnPost } = await import("@/src/domain/posts");
    const { creatorImports } = await import("@/src/db/schema");
    const { publishImport, IMPORT_CONSENT_VERSION } = await import("@/src/connectors/creator-import");
    const db = await createTestDb();
    const u = await makeUser(db);
    const res = await publishImport(db, u, {
      url: "https://www.xiaohongshu.com/explore/abc123",
      consent: true,
      consentVersion: IMPORT_CONSENT_VERSION,
      channel: "lifestyle",
      title: "我的冷泡茶笔记",
      body: "自己写的内容，授权转载",
    });
    await deleteOwnPost(db, u, res.post.id);
    const [row] = await db.select().from(creatorImports);
    expect(row.status).toBe("withdrawn");
  });
});

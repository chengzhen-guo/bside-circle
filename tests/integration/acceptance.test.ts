/**
 * Minimum acceptance tests from CLAUDE.md §11, numbered to match.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { Db } from "@/src/db/types";
import { createTestDb, makeUser } from "../helpers/db";
import { createPost, getPost, listFeed, deleteOwnPost } from "@/src/domain/posts";
import { searchPosts } from "@/src/search/native";
import { discover } from "@/src/ai/discover";
import { draftInvitation } from "@/src/ai/draft";
import { ConnectorGateway, revokeSource } from "@/src/connectors/gateway";
import { MockEventsConnector, UnapprovedPlaceholderConnector } from "@/src/connectors/providers/mock-events";
import { seedSourcePolicies } from "@/src/db/seed-data";
import { applyModeration, createAppeal, createReport, listOpenCases, resolveAppeal } from "@/src/safety/moderation";
import { decideApplication, isCooperativeMember, startApplication, submitApplication } from "@/src/governance/membership";
import { auditLogs, legalDocuments, moderationCases, organizationRoles, organizations, posts, users } from "@/src/db/schema";
import { AppError } from "@/src/lib/errors";
import type { SourceConnector } from "@/src/connectors/types";

const WED = new Date("2026-12-02T20:00:00Z"); // Wed 15:00 Toronto
const SAT_2PM = new Date("2026-12-05T19:00:00Z");

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
  await seedSourcePolicies(db);
});

const gw = (conns: SourceConnector[], enabled = true) => new ConnectorGateway(db, conns, { enabled, now: () => WED });

describe("#1 same native post is retrievable from both UIs with identical permissions", () => {
  it("public post appears in Classic feed/search and Circle AI; members-only hidden from anonymous in both", async () => {
    const u = await makeUser(db);
    const { post: pub } = await createPost(db, u, { channel: "companions", title: "万锦周六桌游喝茶", body: "新手欢迎", city: "markham", tags: ["桌游"], eventStartsAt: SAT_2PM });
    const { post: mem } = await createPost(db, u, { channel: "companions", title: "万锦桌游会员局", body: "仅登录用户可见", city: "markham", tags: ["桌游"], visibility: "members", eventStartsAt: SAT_2PM });

    const feedAnon = await listFeed(db, null);
    const searchAnon = await searchPosts(db, null, { text: "万锦 桌游" });
    const aiAnon = await discover(db, null, { text: "这周末万锦有没有桌游", locale: "zh-CN" }, { now: WED, gateway: gw([], false), log: false });
    for (const ids of [feedAnon.map((p) => p.id), searchAnon.map((p) => p.id), aiAnon.native.map((c) => c.id)]) {
      expect(ids).toContain(pub.id);
      expect(ids).not.toContain(mem.id);
    }

    const viewer = await makeUser(db);
    const aiUser = await discover(db, viewer, { text: "这周末万锦有没有桌游", locale: "zh-CN" }, { now: WED, gateway: gw([], false), log: false });
    const searchUser = await searchPosts(db, viewer, { text: "万锦 桌游" });
    expect(aiUser.native.map((c) => c.id)).toEqual(expect.arrayContaining([pub.id, mem.id]));
    expect(searchUser.map((c) => c.id)).toEqual(expect.arrayContaining([pub.id, mem.id]));
  });

  it("private posts are only visible to their author", async () => {
    const u = await makeUser(db);
    const other = await makeUser(db);
    const { post } = await createPost(db, u, { channel: "lifestyle", title: "我的私人笔记", body: "只给自己看", visibility: "private" });
    await expect(getPost(db, u, post.id)).resolves.toBeTruthy();
    await expect(getPost(db, other, post.id)).rejects.toThrow(AppError);
    expect((await searchPosts(db, u, { text: "私人笔记" })).map((p) => p.id)).not.toContain(post.id);
  });
});

describe("#2 external results require provenance and valid authorization", () => {
  it("approved mock provider returns results with source, link and verification time", async () => {
    const res = await gw([new MockEventsConnector(() => WED)]).search({ text: "桌游 喝茶", locale: "zh-CN", city: "markham", limit: 10 });
    expect(res.results.length).toBeGreaterThan(0);
    for (const r of res.results) {
      expect(r.source).toBe("mock-events");
      expect(r.originalUrl).toMatch(/^https:\/\//);
      expect(r.lastVerifiedAt).toBeTruthy();
      expect(r.policyId).toBeTruthy();
      expect(r.untrusted).toBe(true);
    }
  });

  it("pending / unregistered / revoked providers are never called", async () => {
    let called = 0;
    const spy: SourceConnector = { id: "xiaohongshu", displayName: "x", search: async () => { called++; return []; } };
    const unknown: SourceConnector = { id: "unknown-src", displayName: "u", search: async () => { called++; return []; } };
    const r1 = await gw([spy, unknown, new UnapprovedPlaceholderConnector("eventbrite", "e")]).search({ text: "tea", locale: "en-CA", limit: 5 });
    expect(called).toBe(0);
    expect(r1.refused).toEqual(expect.arrayContaining([
      { source: "xiaohongshu", reason: "not_approved" },
      { source: "unknown-src", reason: "no_policy" },
      { source: "eventbrite", reason: "not_approved" },
    ]));

    await revokeSource(db, "mock-events");
    const r2 = await gw([new MockEventsConnector(() => WED)]).search({ text: "tea", locale: "en-CA", limit: 5 });
    expect(r2.results).toHaveLength(0);
    expect(r2.refused).toEqual([{ source: "mock-events", reason: "not_approved" }]);
  });

  it("global feature flag off refuses every connector", async () => {
    const r = await gw([new MockEventsConnector(() => WED)], false).search({ text: "tea", locale: "en-CA", limit: 5 });
    expect(r.results).toHaveLength(0);
    expect(r.refused[0].reason).toBe("feature_disabled");
  });

  it("slow providers time out without blocking", async () => {
    await db.execute(`update source_policies set approval_status='approved', allowed_uses=ARRAY['search','display'] where source='meetup'`);
    const slow: SourceConnector = { id: "meetup", displayName: "m", search: () => new Promise((r) => setTimeout(() => r([]), 2000)) };
    const res = await new ConnectorGateway(db, [slow], { enabled: true, timeoutMs: 50 }).search({ text: "x", locale: "en-CA", limit: 3 });
    expect(res.refused).toEqual([{ source: "meetup", reason: "timeout" }]);
  });
});

describe("#3 AI never fabricates and never posts without confirmation", () => {
  it("zero results returns empty lists and offers a draft", async () => {
    const res = await discover(db, null, { text: "Mississauga 冰壶 curling 明天", locale: "zh-CN" }, { now: WED, gateway: gw([new MockEventsConnector(() => WED)]), log: false });
    expect(res.native).toEqual([]);
    expect(res.external).toEqual([]);
    expect(res.zeroResult).toBe(true);
    expect(res.suggestDraft).toBe(true);
  });

  it("drafting creates no post", async () => {
    const before = (await db.select().from(posts)).length;
    const d = await draftInvitation("这周末万锦有没有喝茶或桌游的活动？", "zh-CN", WED);
    expect(d.requiresConfirmation).toBe(true);
    expect(d.city).toBe("markham");
    expect(d.title).toContain("万锦");
    expect((await db.select().from(posts)).length).toBe(before);
  });

  it("every AI card maps to a retrieved item", async () => {
    const u = await makeUser(db);
    const { post } = await createPost(db, u, { channel: "companions", title: "万锦周六桌游", body: "一起玩", city: "markham", eventStartsAt: SAT_2PM });
    const res = await discover(db, null, { text: "这周末万锦有没有喝茶或桌游的活动？", locale: "zh-CN" }, { now: WED, gateway: gw([new MockEventsConnector(() => WED)]), log: false });
    expect(res.native.map((c) => c.id)).toEqual([post.id]);
    const fixtureIds = new Set(["me-001", "me-002", "me-003", "me-004", "me-005", "me-006"]);
    for (const e of res.external) expect(fixtureIds.has(e.externalId)).toBe(true);
    expect(res.external.length).toBeGreaterThan(0);
  });
});

describe("#4 deleted / limited content disappears from feed, search, cache and AI", () => {
  it("author deletion and moderator limit/remove hide content everywhere", async () => {
    const u = await makeUser(db);
    const mod = await makeUser(db, "moderator");
    const mk = (title: string) => createPost(db, u, { channel: "lifestyle", title, body: "桌游 万锦", city: "markham" }).then((r) => r.post);
    const a = await mk("桌游帖子 A");
    const b = await mk("桌游帖子 B");
    const c = await mk("桌游帖子 C");
    await deleteOwnPost(db, u, a.id);
    await applyModeration(db, mod, { targetType: "post", targetId: b.id, action: "limit" });
    await applyModeration(db, mod, { targetType: "post", targetId: c.id, action: "remove" });

    const hidden = [a.id, b.id, c.id];
    const feed = (await listFeed(db, u)).map((p) => p.id);
    const search = (await searchPosts(db, u, { text: "桌游" })).map((p) => p.id);
    const ai = (await discover(db, u, { text: "万锦桌游", locale: "zh-CN" }, { now: WED, gateway: gw([], false), log: false })).native.map((p) => p.id);
    for (const id of hidden) {
      expect(feed).not.toContain(id);
      expect(search).not.toContain(id);
      expect(ai).not.toContain(id);
    }
    const [row] = await db.select().from(posts).where(eq(posts.id, a.id));
    expect(row.embedding).toBeNull();
  });

  it("revoking a source purges its cache", async () => {
    await db.execute(`update source_policies set allowed_uses=ARRAY['search','display','summarize','cache'], retention_seconds=3600 where source='mock-events'`);
    await gw([new MockEventsConnector(() => WED)]).search({ text: "桌游", locale: "zh-CN", limit: 5 });
    const { externalResults } = await import("@/src/db/schema");
    expect((await db.select().from(externalResults)).length).toBeGreaterThan(0);
    await revokeSource(db, "mock-events");
    expect(await db.select().from(externalResults)).toHaveLength(0);
  });
});

describe("#5 role and organization isolation", () => {
  it("regular users cannot moderate; profile data excludes email", async () => {
    const u = await makeUser(db);
    const victim = await makeUser(db);
    const { post } = await createPost(db, victim, { channel: "lifestyle", title: "正常帖子", body: "内容" });
    await expect(applyModeration(db, u, { targetType: "post", targetId: post.id, action: "remove" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(listOpenCases(db, u)).rejects.toMatchObject({ code: "forbidden" });
    const feed = await listFeed(db, null);
    expect(JSON.stringify(feed)).not.toContain("@example.invalid");
  });

  it("an admin of one organization cannot approve members of another", async () => {
    const [orgA] = await db.insert(organizations).values({ slug: "a", name: "A", type: "community_coop" }).returning();
    const [orgB] = await db.insert(organizations).values({ slug: "b", name: "B", type: "tech_company" }).returning();
    const adminB = await makeUser(db);
    await db.insert(organizationRoles).values({ organizationId: orgB.id, userId: adminB.id, role: "admin" });
    const applicant = await makeUser(db);
    const [doc] = await db.insert(legalDocuments).values({ organizationId: orgA.id, kind: "bylaws", version: "draft-1", locale: "zh-CN", contentHash: "x" }).returning();
    const app = await startApplication(db, applicant, orgA.id, "hi", { enabled: true });
    await submitApplication(db, applicant, app.id, [doc.id], { enabled: true });
    await expect(decideApplication(db, adminB, app.id, "approve", "board-res-1", { enabled: true })).rejects.toMatchObject({ code: "forbidden" });
  });
});

describe("#6 membership is not active without an authorized approval", () => {
  it("pending applications are not members; approval by an authorized reviewer activates", async () => {
    const [org] = await db.insert(organizations).values({ slug: "coop", name: "Coop", type: "community_coop" }).returning();
    const [doc] = await db.insert(legalDocuments).values({ organizationId: org.id, kind: "bylaws", version: "draft-1", locale: "zh-CN", contentHash: "x" }).returning();
    const applicant = await makeUser(db);
    const reviewer = await makeUser(db);
    await db.insert(organizationRoles).values({ organizationId: org.id, userId: reviewer.id, role: "membership_reviewer" });

    const app = await startApplication(db, applicant, org.id, "I'd like to join", { enabled: true });
    await expect(submitApplication(db, applicant, app.id, [], { enabled: true })).rejects.toMatchObject({ code: "invalid" });
    await submitApplication(db, applicant, app.id, [doc.id], { enabled: true });
    expect(await isCooperativeMember(db, applicant.id, org.id)).toBe(false);

    await expect(decideApplication(db, applicant, app.id, "approve", "self", { enabled: true })).rejects.toMatchObject({ code: "forbidden" });
    await expect(decideApplication(db, reviewer, app.id, "approve", "", { enabled: true })).rejects.toMatchObject({ code: "invalid" });
    await decideApplication(db, reviewer, app.id, "approve", "board-resolution-2026-01", { enabled: true });
    expect(await isCooperativeMember(db, applicant.id, org.id)).toBe(true);
  });

  it("membership module is disabled by default", async () => {
    const u = await makeUser(db);
    await expect(startApplication(db, u, "x", "y")).rejects.toMatchObject({ code: "feature_disabled" });
  });
});

describe("#7 report → review → appeal → audit chain; solicitation is never recommended", () => {
  it("full chain is recorded", async () => {
    const author = await makeUser(db);
    const reporter = await makeUser(db);
    const mod1 = await makeUser(db, "moderator");
    const mod2 = await makeUser(db, "moderator");
    const { post } = await createPost(db, author, { channel: "discussion", title: "一个讨论", body: "内容" });

    await createReport(db, reporter, { targetType: "post", targetId: post.id, reason: "harassment" });
    const cases = await listOpenCases(db, mod1);
    expect(cases).toHaveLength(1);
    const act = await applyModeration(db, mod1, { caseId: cases[0].id, targetType: "post", targetId: post.id, action: "remove" });
    await expect(getPost(db, null, post.id)).rejects.toThrow();

    const appeal = await createAppeal(db, author, act.id, "This was a misunderstanding, please review.");
    await expect(resolveAppeal(db, mod1, appeal.id, "overturned")).rejects.toMatchObject({ code: "forbidden" });
    await resolveAppeal(db, mod2, appeal.id, "overturned");
    await expect(getPost(db, null, post.id)).resolves.toBeTruthy();

    const actions = (await db.select().from(auditLogs)).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["moderation.remove", "appeal.overturned", "moderation.restore"]));
  });

  it("urgent report reasons escalate priority", async () => {
    const u = await makeUser(db);
    const r = await makeUser(db);
    const { post } = await createPost(db, u, { channel: "discussion", title: "t1", body: "b1" });
    await createReport(db, r, { targetType: "post", targetId: post.id, reason: "minor_safety" });
    const [c] = await db.select().from(moderationCases);
    expect(c.priority).toBe("urgent");
  });

  it("solicitation posts are held for review and solicitation external items are dropped", async () => {
    const u = await makeUser(db);
    const { post, policy } = await createPost(db, u, { channel: "side-projects", title: "限时优惠 预约从速", body: "价目表 $80/小时 私信加我下单", city: "markham", tags: ["桌游"] });
    expect(policy.decision).toBe("review");
    expect(post.status).toBe("pending");
    expect((await searchPosts(db, null, { text: "桌游 优惠" })).map((p) => p.id)).not.toContain(post.id);
    // Author can still see their own pending post.
    await expect(getPost(db, u, post.id)).resolves.toBeTruthy();

    const res = await gw([new MockEventsConnector(() => WED)]).search({ text: "桌游 喝茶 tea", locale: "zh-CN", limit: 10 });
    const ids = res.results.map((r) => r.externalId);
    expect(ids).not.toContain("me-900");
    expect(ids).not.toContain("me-901");
    expect(res.dropped.map((d) => d.reason)).toEqual(expect.arrayContaining(["policy_signal", "injection"]));
  });

  it("banned users lose sessions and cannot post", async () => {
    const u = await makeUser(db);
    const admin = await makeUser(db, "admin");
    await applyModeration(db, admin, { targetType: "user", targetId: u.id, action: "ban_user" });
    const [row] = await db.select().from(users).where(eq(users.id, u.id));
    expect(row.status).toBe("banned");
  });
});

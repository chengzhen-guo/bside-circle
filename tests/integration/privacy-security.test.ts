/**
 * Privacy rights + security hardening (ADR-0012).
 */
import { beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type { Db } from "@/src/db/types";
import { createTestDb, makeUser } from "../helpers/db";
import { addComment, createPost, listFeed, toggleBookmark, toggleLike } from "@/src/domain/posts";
import { toggleFollow } from "@/src/domain/profiles";
import { login } from "@/src/domain/auth";
import { notify } from "@/src/domain/notifications";
import { deleteMyAccount, exportMyData, DELETED_DISPLAY_NAME } from "@/src/domain/privacy";
import { searchPosts } from "@/src/search/native";
import { discover } from "@/src/ai/discover";
import { ConnectorGateway } from "@/src/connectors/gateway";
import { createReport } from "@/src/safety/moderation";
import { auditLogs, bookmarks, comments, dataRequests, follows, notifications, posts, profiles, reactions, sessions, users } from "@/src/db/schema";
import { AppError } from "@/src/lib/errors";
import { resetRateLimits } from "@/src/lib/rate-limit";

const WED = new Date("2026-12-02T20:00:00Z");
const SAT_2PM = new Date("2026-12-05T19:00:00Z");
const PASSWORD = "correct-horse-battery"; // matches tests/helpers/db.ts

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
});

const noGateway = () => new ConnectorGateway(db, [], { enabled: false, now: () => WED });
const emailOf = async (id: string) => (await db.select({ e: users.email }).from(users).where(eq(users.id, id)))[0].e;

async function scenario() {
  const a = await makeUser(db);
  const b = await makeUser(db);
  const { post: aPost } = await createPost(db, a, { channel: "companions", title: "万锦周六桌游喝茶", body: "新手欢迎 A", city: "markham", tags: ["桌游"], eventStartsAt: SAT_2PM });
  const { post: bPost } = await createPost(db, b, { channel: "lifestyle", title: "B 的秘密茶会", body: "B private body text", city: "toronto", tags: ["喝茶"] });
  await addComment(db, a, bPost.id, "A comments on B");
  await addComment(db, b, aPost.id, "B comments on A");
  await toggleBookmark(db, a, bPost.id);
  await toggleLike(db, a, bPost.id);
  await toggleFollow(db, a, b.id);
  await toggleFollow(db, b, a.id);
  await createReport(db, a, { targetType: "post", targetId: bPost.id, reason: "spam", details: "A's report details" });
  await createReport(db, b, { targetType: "post", targetId: aPost.id, reason: "harassment", details: "B secret report about A" });
  await notify(db, a.id, "system", { msg: "hello A" });
  await notify(db, b.id, "system", { msg: "hello B" });
  return { a, b, aPost, bPost };
}

describe("data export", () => {
  it("contains the requester's data and records a completed data_request", async () => {
    const { a, aPost, bPost } = await scenario();
    const data = await exportMyData(db, a);
    expect(data.account.email).toBe(await emailOf(a.id));
    expect(data.profile?.handle).toBe(a.handle);
    expect(data.posts.map((p) => p.id)).toEqual([aPost.id]);
    expect(data.comments.map((c) => c.body)).toEqual(["A comments on B"]);
    expect(data.bookmarks.map((x) => x.postId)).toEqual([bPost.id]);
    expect(data.follows.following.map((f) => f.handle)).toEqual([expect.any(String)]);
    expect(data.reports).toHaveLength(1);
    expect(data.reports[0]).toMatchObject({ reason: "spam", status: "open" });
    expect(data.notifications.some((n) => JSON.stringify(n.payload).includes("hello A"))).toBe(true);
    expect(data.dataRequests).toEqual([expect.objectContaining({ kind: "export", status: "completed" })]);

    const rows = await db.select().from(dataRequests).where(eq(dataRequests.userId, a.id));
    expect(rows).toEqual([expect.objectContaining({ kind: "export", status: "completed" })]);
  });

  it("excludes secrets, other users' PII and moderation internals; A's export never contains B data", async () => {
    const { a, b, bPost } = await scenario();
    const json = JSON.stringify(await exportMyData(db, a));
    const [aUser] = await db.select().from(users).where(eq(users.id, a.id));
    const aSessions = await db.select().from(sessions).where(eq(sessions.userId, a.id));

    expect(json).not.toContain(aUser.passwordHash);
    expect(json).not.toMatch(/scrypt\$/);
    expect(json).not.toMatch(/passwordHash|password_hash|tokenHash|token_hash/i);
    for (const s of aSessions) expect(json).not.toContain(s.tokenHash);

    expect(json).not.toContain(await emailOf(b.id));
    // B's account id may only appear inside A's own notification payloads (e.g. "x commented").
    const rest = JSON.parse(json);
    delete rest.notifications;
    expect(JSON.stringify(rest)).not.toContain(b.id);
    expect(json).not.toContain("B private body text");
    expect(json).not.toContain("B comments on A");
    expect(json).not.toContain("B secret report about A");
    expect(json).not.toContain("harassment");
    expect(json).not.toContain("hello B");
    expect(json).not.toContain("A's report details"); // reason/status only
    expect(json).not.toMatch(/caseId|case_id/);
    // B's post id is legitimately present (A bookmarked/commented/reported it) — but nothing else of B.
    expect(json).toContain(bPost.id);
  });

  it("omits deleted posts and requires an active session", async () => {
    const a = await makeUser(db);
    const { post } = await createPost(db, a, { channel: "lifestyle", title: "gone", body: "gone body" });
    await db.update(posts).set({ status: "deleted" }).where(eq(posts.id, post.id));
    expect((await exportMyData(db, a)).posts).toEqual([]);
    await expect(exportMyData(db, null)).rejects.toMatchObject({ code: "unauthenticated" });
  });
});

describe("account deletion", () => {
  it("requires the typed handle", async () => {
    const a = await makeUser(db);
    await expect(deleteMyAccount(db, a, "not-my-handle")).rejects.toMatchObject({ code: "invalid" });
    const [u] = await db.select().from(users).where(eq(users.id, a.id));
    expect(u.status).toBe("active");
  });

  it("scrubs PII, hides content everywhere, removes relations and blocks login", async () => {
    const { a, b, aPost } = await scenario();
    const email = await emailOf(a.id);
    await db.update(profiles).set({ bio: "my bio", city: "markham", interests: ["桌游"] }).where(eq(profiles.userId, a.id));

    // Visible everywhere before deletion.
    const ai = () => discover(db, null, { text: "这周末万锦有没有桌游", locale: "zh-CN" }, { now: WED, gateway: noGateway(), log: false });
    expect((await listFeed(db, null)).map((p) => p.id)).toContain(aPost.id);
    expect((await ai()).native.map((p) => p.id)).toContain(aPost.id);

    await deleteMyAccount(db, a, a.handle);

    const [u] = await db.select().from(users).where(eq(users.id, a.id));
    expect(u.status).toBe("deleted");
    expect(u.email).toBe(`deleted+${a.id}@deleted.invalid`);
    expect(u.passwordHash.startsWith("scrypt$")).toBe(false);
    const [p] = await db.select().from(profiles).where(eq(profiles.userId, a.id));
    expect(p).toMatchObject({ displayName: DELETED_DISPLAY_NAME, bio: "", city: null, interests: [] });

    const myPosts = await db.select().from(posts).where(eq(posts.authorId, a.id));
    expect(myPosts.every((x) => x.status === "deleted" && x.embedding === null)).toBe(true);
    const myComments = await db.select().from(comments).where(eq(comments.authorId, a.id));
    expect(myComments.every((c) => c.status === "deleted")).toBe(true);

    for (const v of [null, b]) {
      expect((await listFeed(db, v)).map((x) => x.id)).not.toContain(aPost.id);
      expect((await searchPosts(db, v, { text: "万锦 桌游" })).map((x) => x.id)).not.toContain(aPost.id);
    }
    expect((await ai()).native.map((x) => x.id)).not.toContain(aPost.id);

    expect(await db.select().from(sessions).where(eq(sessions.userId, a.id))).toEqual([]);
    expect(await db.select().from(bookmarks).where(eq(bookmarks.userId, a.id))).toEqual([]);
    expect(await db.select().from(reactions).where(eq(reactions.userId, a.id))).toEqual([]);
    expect(await db.select().from(notifications).where(eq(notifications.userId, a.id))).toEqual([]);
    expect(await db.select().from(follows).where(eq(follows.followerId, a.id))).toEqual([]);
    expect(await db.select().from(follows).where(eq(follows.followeeId, a.id))).toEqual([]);

    const dr = await db.select().from(dataRequests).where(and(eq(dataRequests.userId, a.id), eq(dataRequests.kind, "delete")));
    expect(dr).toEqual([expect.objectContaining({ status: "completed" })]);
    const logs = await db.select().from(auditLogs).where(eq(auditLogs.action, "account.delete"));
    expect(logs).toEqual([expect.objectContaining({ actorId: a.id, targetId: a.id })]);

    // B's data untouched.
    const [bUser] = await db.select().from(users).where(eq(users.id, b.id));
    expect(bUser.status).toBe("active");

    // Cannot log in with old credentials (email scrubbed), nor with the scrubbed email.
    await expect(login(db, email, PASSWORD, "t1")).rejects.toBeInstanceOf(AppError);
    await expect(login(db, u.email, PASSWORD, "t2")).rejects.toBeInstanceOf(AppError);
  });
});

describe("rate limits", () => {
  it("limits post creation", async () => {
    const a = await makeUser(db);
    for (let i = 0; i < 10; i++) await createPost(db, a, { channel: "lifestyle", title: `post ${i}`, body: "body" });
    await expect(createPost(db, a, { channel: "lifestyle", title: "one too many", body: "body" })).rejects.toMatchObject({ code: "rate_limited" });
  });

  it("limits reports", async () => {
    const a = await makeUser(db);
    const b = await makeUser(db);
    const { post } = await createPost(db, b, { channel: "lifestyle", title: "target", body: "body" });
    for (let i = 0; i < 20; i++) await createReport(db, a, { targetType: "post", targetId: post.id, reason: "spam" });
    await expect(createReport(db, a, { targetType: "post", targetId: post.id, reason: "spam" })).rejects.toMatchObject({ code: "rate_limited" });
  });

  it("limits data requests", async () => {
    const a = await makeUser(db);
    for (let i = 0; i < 5; i++) await exportMyData(db, a);
    await expect(exportMyData(db, a)).rejects.toMatchObject({ code: "rate_limited" });
    resetRateLimits();
  });
});

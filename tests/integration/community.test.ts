/**
 * Community completeness: post editing (with re-moderation), comment deletion,
 * cursor pagination, notifications and the appeal flow.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type { Db } from "@/src/db/types";
import { createTestDb, makeUser } from "../helpers/db";
import {
  addComment,
  createPost,
  deleteOwnComment,
  editPost,
  getPost,
  listComments,
  listFeed,
} from "@/src/domain/posts";
import { listNotifications, markAllRead, unreadCount } from "@/src/domain/inbox";
import { applyModeration, createAppeal, listOpenAppeals, resolveAppeal } from "@/src/safety/moderation";
import { searchPosts } from "@/src/search/native";
import { moderationCases, posts } from "@/src/db/schema";

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
});

const base = { channel: "lifestyle" as const, title: "周末多伦多徒步", body: "一起去 Don Valley 走走", city: "toronto", tags: ["徒步"] };

describe("post editing", () => {
  it("author edits title/body/tags; editedAt set; others cannot edit", async () => {
    const u = await makeUser(db);
    const other = await makeUser(db);
    const { post } = await createPost(db, u, base);
    expect(post.editedAt).toBeNull();

    const { post: edited } = await editPost(db, u, post.id, { ...base, title: "周日多伦多徒步", tags: ["徒步", "户外"] });
    expect(edited.title).toBe("周日多伦多徒步");
    expect(edited.tags).toEqual(["徒步", "户外"]);
    expect(edited.status).toBe("active");
    expect(edited.editedAt).toBeInstanceOf(Date);
    expect((await getPost(db, null, post.id)).editedAt).toBeTruthy();

    await expect(editPost(db, other, post.id, base)).rejects.toMatchObject({ code: "not_found" });
    await expect(editPost(db, null, post.id, base)).rejects.toMatchObject({ code: "unauthenticated" });
  });

  it("an edit that introduces solicitation sends the post back to pending with a moderation case", async () => {
    const u = await makeUser(db);
    const { post } = await createPost(db, u, base);
    expect((await searchPosts(db, null, { text: "徒步" })).map((p) => p.id)).toContain(post.id);

    const { post: edited, policy } = await editPost(db, u, post.id, { ...base, body: "限时优惠 私信加我下单 价目表" });
    expect(policy.decision).toBe("review");
    expect(edited.status).toBe("pending");
    const cases = await db
      .select()
      .from(moderationCases)
      .where(and(eq(moderationCases.targetId, post.id), eq(moderationCases.status, "open")));
    expect(cases).toHaveLength(1);
    expect((await listFeed(db, null)).map((p) => p.id)).not.toContain(post.id);
    expect((await searchPosts(db, null, { text: "徒步" })).map((p) => p.id)).not.toContain(post.id);
  });

  it("editing cannot lift a moderator limit, and removed posts cannot be edited", async () => {
    const u = await makeUser(db);
    const mod = await makeUser(db, "moderator");
    const { post } = await createPost(db, u, base);
    await applyModeration(db, mod, { targetType: "post", targetId: post.id, action: "limit" });
    const { post: edited } = await editPost(db, u, post.id, { ...base, body: "改得很干净的内容" });
    expect(edited.status).toBe("limited");
    await applyModeration(db, mod, { targetType: "post", targetId: post.id, action: "remove" });
    await expect(editPost(db, u, post.id, base)).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("comment deletion", () => {
  it("author soft-deletes own comment; others cannot; moderators remove via moderation", async () => {
    const author = await makeUser(db);
    const commenter = await makeUser(db);
    const mod = await makeUser(db, "moderator");
    const { post } = await createPost(db, author, base);
    const c1 = await addComment(db, commenter, post.id, "我也想去！");
    const c2 = await addComment(db, commenter, post.id, "几点出发？");

    await expect(deleteOwnComment(db, author, c1.id)).rejects.toMatchObject({ code: "not_found" });
    expect(await deleteOwnComment(db, commenter, c1.id)).toBe(post.id);
    await expect(deleteOwnComment(db, commenter, c1.id)).rejects.toMatchObject({ code: "not_found" });

    await applyModeration(db, mod, { targetType: "comment", targetId: c2.id, action: "remove" });
    expect(await listComments(db, null, post.id)).toHaveLength(0);
    expect((await getPost(db, null, post.id)).commentCount).toBe(0);
  });
});

describe("pagination", () => {
  it("before-cursor pages through feed, channel and profile without overlap", async () => {
    const u = await makeUser(db);
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      const { post } = await createPost(db, u, { ...base, title: `帖子 ${i}` });
      await db.update(posts).set({ createdAt: new Date(Date.UTC(2026, 10, 1 + i)) }).where(eq(posts.id, post.id));
      ids.push(post.id);
    }
    const page1 = await listFeed(db, null, { limit: 2 });
    const page2 = await listFeed(db, null, { limit: 2, before: page1.at(-1)!.createdAt });
    const page3 = await listFeed(db, null, { limit: 2, before: page2.at(-1)!.createdAt });
    expect([...page1, ...page2, ...page3].map((p) => p.id)).toEqual([...ids].reverse());

    const ch = await listFeed(db, null, { channel: "lifestyle", limit: 3, before: page1[0].createdAt });
    expect(ch.map((p) => p.id)).toEqual([ids[3], ids[2], ids[1]]);
    const prof = await listFeed(db, null, { authorId: u.id, limit: 10, before: page2[0].createdAt });
    expect(prof.map((p) => p.id)).toEqual([ids[1], ids[0]]);
  });
});

describe("notifications", () => {
  it("post author is notified of others' comments but not their own; mark-all-read clears unread", async () => {
    const author = await makeUser(db);
    const other = await makeUser(db);
    const { post } = await createPost(db, author, base);
    await addComment(db, author, post.id, "自己补充一句");
    expect(await unreadCount(db, author)).toBe(0);

    const c = await addComment(db, other, post.id, "算我一个");
    const list = await listNotifications(db, author);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ kind: "comment", payload: { postId: post.id, commentId: c.id } });
    expect(await unreadCount(db, author)).toBe(1);
    // Notifications are private to their owner.
    expect(await listNotifications(db, other)).toHaveLength(0);

    await markAllRead(db, author);
    expect(await unreadCount(db, author)).toBe(0);
  });

  it("content owner is notified of moderation actions (not of dismissals)", async () => {
    const u = await makeUser(db);
    const mod = await makeUser(db, "moderator");
    const { post } = await createPost(db, u, base);
    await applyModeration(db, mod, { targetType: "post", targetId: post.id, action: "dismiss" });
    expect(await listNotifications(db, u)).toHaveLength(0);
    const act = await applyModeration(db, mod, { targetType: "post", targetId: post.id, action: "remove" });
    const [n] = await listNotifications(db, u);
    expect(n).toMatchObject({ kind: "moderation", payload: { actionId: act.id, action: "remove", targetId: post.id } });
  });
});

describe("appeal flow", () => {
  it("owner appeals from a moderation notification; a different moderator overturns; appellant notified", async () => {
    const u = await makeUser(db);
    const mod1 = await makeUser(db, "moderator");
    const mod2 = await makeUser(db, "moderator");
    const stranger = await makeUser(db);
    const { post } = await createPost(db, u, base);
    await applyModeration(db, mod1, { targetType: "post", targetId: post.id, action: "remove" });
    const [n] = await listNotifications(db, u);
    const actionId = n.payload.actionId!;

    await expect(createAppeal(db, stranger, actionId, "Not my post but I object")).rejects.toMatchObject({ code: "forbidden" });
    const appeal = await createAppeal(db, u, actionId, "这是正常的徒步邀请，没有违规。");
    await expect(createAppeal(db, u, actionId, "再申诉一次可以吗")).rejects.toMatchObject({ code: "conflict" });

    await expect(listOpenAppeals(db, u)).rejects.toMatchObject({ code: "forbidden" });
    const queue = await listOpenAppeals(db, mod2);
    expect(queue.map((a) => a.id)).toEqual([appeal.id]);
    expect(queue[0]).toMatchObject({ action: "remove", targetId: post.id, originalModeratorId: mod1.id });

    await expect(resolveAppeal(db, mod1, appeal.id, "overturned")).rejects.toMatchObject({ code: "forbidden" });
    await resolveAppeal(db, mod2, appeal.id, "overturned");
    expect((await getPost(db, null, post.id)).status).toBe("active");
    expect(await listOpenAppeals(db, mod2)).toHaveLength(0);

    const kinds = (await listNotifications(db, u)).map((x) => `${x.kind}:${x.payload.outcome ?? x.payload.action}`);
    expect(kinds).toEqual(expect.arrayContaining(["appeal:overturned", "moderation:restore", "moderation:remove"]));
  });
});

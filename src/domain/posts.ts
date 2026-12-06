import { and, desc, eq, inArray, lt, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/src/db/types";
import {
  bookmarks,
  CHANNELS,
  comments,
  creatorImports,
  moderationCases,
  posts,
  profiles,
  reactions,
} from "@/src/db/schema";
import { AppError } from "@/src/lib/errors";
import { flags } from "@/src/lib/flags";
import { areaById } from "@/src/lib/geo";
import { getEmbedder } from "@/src/search/embedding";
import { audit } from "@/src/safety/audit";
import { assertWithinLimits } from "@/src/safety/abuse";
import { checkContent } from "@/src/safety/policy";
import { notify } from "./notifications";
import { isModerator, requireActive, type Viewer } from "./actor";

/* ───────────────────────── Visibility (single source of truth) ───────────────────────── */

/**
 * SQL predicate for posts a viewer may see in feeds/search/AI retrieval.
 * Used by every listing path so Classic and AI UIs stay consistent (acceptance #1, #4).
 */
export function listableFilter(viewer: Viewer): SQL {
  const parts: SQL[] = [eq(posts.status, "active")];
  parts.push(
    viewer
      ? or(eq(posts.visibility, "public"), eq(posts.visibility, "members"))!
      : eq(posts.visibility, "public"),
  );
  if (!flags.showSynthetic) parts.push(eq(posts.isSynthetic, false));
  return and(...parts)!;
}

type PostRow = typeof posts.$inferSelect;

/** Detail-page access: owners and moderators can also see their pending/limited posts. */
export function canView(viewer: Viewer, post: PostRow): boolean {
  if (post.isSynthetic && !flags.showSynthetic) return false;
  if (post.status === "deleted") return false;
  const isOwner = !!viewer && viewer.id === post.authorId;
  if (isModerator(viewer)) return true;
  if (post.status === "removed") return false;
  if (post.status !== "active" && !isOwner) return false;
  if (post.visibility === "private") return isOwner;
  if (post.visibility === "members") return !!viewer;
  return true;
}

/* ───────────────────────── Create ───────────────────────── */

const optionalDate = z
  .union([z.string(), z.date(), z.null()])
  .optional()
  .transform((v) => (v ? new Date(v) : null))
  .refine((d) => d === null || !Number.isNaN(d.getTime()), "invalid_date");

export const createPostSchema = z.object({
  channel: z.enum(CHANNELS),
  title: z.string().trim().min(2).max(120),
  body: z.string().trim().min(2).max(8000),
  city: z
    .string()
    .trim()
    .max(40)
    .optional()
    .nullable()
    .transform((c) => (c ? (areaById(c)?.id ?? c) : null)),
  tags: z
    .array(z.string().trim().toLowerCase().min(1).max(24))
    .max(8)
    .default([]),
  eventStartsAt: optionalDate,
  eventEndsAt: optionalDate,
  visibility: z.enum(["public", "members", "private"]).default("public"),
  locale: z.enum(["zh-CN", "en-CA"]).default("zh-CN"),
  origin: z.enum(["native", "ai_draft", "creator_import"]).default("native"),
});
export type CreatePostInput = z.input<typeof createPostSchema>;

export function splitTags(raw: string | null | undefined): string[] {
  return (raw ?? "")
    .split(/[,，、#\s]+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 8);
}

export async function createPost(
  db: Db,
  viewer: Viewer,
  input: CreatePostInput,
  opts: { isSynthetic?: boolean } = {},
) {
  const actor = requireActive(viewer);
  const data = createPostSchema.parse(input);
  assertWithinLimits(actor.id, "post");
  if (data.eventStartsAt && data.eventEndsAt && data.eventEndsAt < data.eventStartsAt) {
    throw new AppError("invalid", "event_end_before_start");
  }
  const policy = checkContent(data.title, data.body, data.tags.join(" "));
  const embedding = await getEmbedder().embed(`${data.title}\n${data.body}\n${data.tags.join(" ")}`);

  const [post] = await db
    .insert(posts)
    .values({
      ...data,
      authorId: actor.id,
      status: policy.decision === "allow" ? "active" : "pending",
      isSynthetic: opts.isSynthetic ?? false,
      embedding,
    })
    .returning();

  if (policy.decision === "review") {
    await db.insert(moderationCases).values({
      targetType: "post",
      targetId: post.id,
      trigger: "policy_check",
      priority: policy.priority,
      signals: policy.signals,
    });
  }
  return { post, policy };
}

/* ───────────────────────── Edit ───────────────────────── */

export const editPostSchema = createPostSchema.pick({
  title: true,
  body: true,
  city: true,
  tags: true,
  eventStartsAt: true,
  eventEndsAt: true,
});
export type EditPostInput = z.input<typeof editPostSchema>;

/**
 * Author-only edit. Content is re-checked: a newly flagged post goes back to `pending`
 * with a moderation case, so editing can never slip content past review.
 * Moderator-imposed states (limited/removed) are never lifted by an edit.
 */
export async function editPost(db: Db, viewer: Viewer, id: string, input: EditPostInput) {
  const actor = requireActive(viewer);
  const row = await getOwnPostForEdit(db, actor, id);
  const data = editPostSchema.parse(input);
  if (data.eventStartsAt && data.eventEndsAt && data.eventEndsAt < data.eventStartsAt) {
    throw new AppError("invalid", "event_end_before_start");
  }
  const policy = checkContent(data.title, data.body, data.tags.join(" "));
  const embedding = await getEmbedder().embed(`${data.title}\n${data.body}\n${data.tags.join(" ")}`);
  const status = policy.decision === "review" && row.status === "active" ? "pending" : row.status;

  const [post] = await db
    .update(posts)
    .set({ ...data, status, embedding, editedAt: new Date() })
    .where(eq(posts.id, id))
    .returning();

  if (policy.decision === "review") {
    const [open] = await db
      .select({ id: moderationCases.id })
      .from(moderationCases)
      .where(
        and(eq(moderationCases.targetType, "post"), eq(moderationCases.targetId, id), eq(moderationCases.status, "open")),
      )
      .limit(1);
    if (!open) {
      await db.insert(moderationCases).values({
        targetType: "post",
        targetId: id,
        trigger: "policy_check",
        priority: policy.priority,
        signals: policy.signals,
      });
    }
  }
  await audit(db, { actorId: actor.id, action: "post.edit", targetType: "post", targetId: id, metadata: { status } });
  return { post, policy };
}

/** Raw post row for the author's edit form (author only; removed posts are not editable). */
export async function getOwnPostForEdit(db: Db, viewer: Viewer, id: string) {
  const actor = requireActive(viewer);
  const [row] = await db.select().from(posts).where(eq(posts.id, id)).limit(1);
  if (!row || row.authorId !== actor.id || row.status === "deleted" || row.status === "removed") {
    throw new AppError("not_found");
  }
  return row;
}

/* ───────────────────────── Read ───────────────────────── */

export const postCardFields = {
  id: posts.id,
  title: posts.title,
  body: posts.body,
  channel: posts.channel,
  city: posts.city,
  tags: posts.tags,
  status: posts.status,
  visibility: posts.visibility,
  eventStartsAt: posts.eventStartsAt,
  eventEndsAt: posts.eventEndsAt,
  isSynthetic: posts.isSynthetic,
  origin: posts.origin,
  createdAt: posts.createdAt,
  editedAt: posts.editedAt,
  authorId: posts.authorId,
  authorHandle: profiles.handle,
  authorName: profiles.displayName,
  likeCount: sql<number>`(select count(*)::int from ${reactions} r where r.post_id = ${posts.id})`,
  commentCount: sql<number>`(select count(*)::int from ${comments} c where c.post_id = ${posts.id} and c.status = 'active')`,
};

export async function listFeed(
  db: Db,
  viewer: Viewer,
  opts: { channel?: string; authorId?: string; before?: Date; limit?: number } = {},
) {
  const conds: SQL[] = [listableFilter(viewer)];
  if (opts.channel) conds.push(eq(posts.channel, opts.channel as (typeof CHANNELS)[number]));
  if (opts.authorId) conds.push(eq(posts.authorId, opts.authorId));
  if (opts.before) conds.push(lt(posts.createdAt, opts.before));
  return db
    .select(postCardFields)
    .from(posts)
    .innerJoin(profiles, eq(profiles.userId, posts.authorId))
    .where(and(...conds))
    .orderBy(desc(posts.createdAt))
    .limit(Math.min(opts.limit ?? 20, 50));
}

export type PostCard = Awaited<ReturnType<typeof listFeed>>[number];

export async function getPost(db: Db, viewer: Viewer, id: string) {
  const [row] = await db.select().from(posts).where(eq(posts.id, id)).limit(1);
  if (!row || !canView(viewer, row)) throw new AppError("not_found");
  const [card] = await db
    .select(postCardFields)
    .from(posts)
    .innerJoin(profiles, eq(profiles.userId, posts.authorId))
    .where(eq(posts.id, id));
  let liked = false;
  let bookmarked = false;
  if (viewer) {
    liked = !!(
      await db
        .select({ p: reactions.postId })
        .from(reactions)
        .where(and(eq(reactions.postId, id), eq(reactions.userId, viewer.id)))
    ).length;
    bookmarked = !!(
      await db
        .select({ p: bookmarks.postId })
        .from(bookmarks)
        .where(and(eq(bookmarks.postId, id), eq(bookmarks.userId, viewer.id)))
    ).length;
  }
  return { ...card, liked, bookmarked };
}

/* ───────────────────────── Mutations ───────────────────────── */

export async function deleteOwnPost(db: Db, viewer: Viewer, id: string) {
  const actor = requireActive(viewer);
  const [row] = await db.select().from(posts).where(eq(posts.id, id)).limit(1);
  if (!row || row.authorId !== actor.id) throw new AppError("not_found");
  // Soft delete + drop embedding so it can never resurface in vector retrieval.
  await db.update(posts).set({ status: "deleted", embedding: null }).where(eq(posts.id, id));
  // Keep the creator-import record in sync (deleting an imported post == withdrawing it).
  await db
    .update(creatorImports)
    .set({ status: "withdrawn", withdrawnAt: new Date() })
    .where(and(eq(creatorImports.postId, id), eq(creatorImports.status, "published")));
  await audit(db, { actorId: actor.id, action: "post.delete_own", targetType: "post", targetId: id });
}

async function assertInteractable(db: Db, viewer: Viewer, postId: string) {
  const actor = requireActive(viewer);
  const [row] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
  if (!row || row.status !== "active" || !canView(actor, row)) throw new AppError("not_found");
  return actor;
}

export async function toggleLike(db: Db, viewer: Viewer, postId: string) {
  const actor = await assertInteractable(db, viewer, postId);
  const where = and(eq(reactions.postId, postId), eq(reactions.userId, actor.id), eq(reactions.kind, "like"));
  const existing = await db.select().from(reactions).where(where);
  if (existing.length) {
    await db.delete(reactions).where(where);
    return false;
  }
  await db.insert(reactions).values({ postId, userId: actor.id, kind: "like" });
  return true;
}

export async function toggleBookmark(db: Db, viewer: Viewer, postId: string) {
  const actor = await assertInteractable(db, viewer, postId);
  const where = and(eq(bookmarks.postId, postId), eq(bookmarks.userId, actor.id));
  const existing = await db.select().from(bookmarks).where(where);
  if (existing.length) {
    await db.delete(bookmarks).where(where);
    return false;
  }
  await db.insert(bookmarks).values({ postId, userId: actor.id });
  return true;
}

export async function listBookmarks(db: Db, viewer: Viewer) {
  const actor = requireActive(viewer);
  const ids = (
    await db
      .select({ id: bookmarks.postId })
      .from(bookmarks)
      .where(eq(bookmarks.userId, actor.id))
      .orderBy(desc(bookmarks.createdAt))
      .limit(100)
  ).map((r) => r.id);
  if (!ids.length) return [];
  return db
    .select(postCardFields)
    .from(posts)
    .innerJoin(profiles, eq(profiles.userId, posts.authorId))
    .where(and(inArray(posts.id, ids), listableFilter(actor)))
    .orderBy(desc(posts.createdAt));
}

/* ───────────────────────── Comments ───────────────────────── */

export const commentSchema = z.object({ body: z.string().trim().min(1).max(2000) });

export async function addComment(db: Db, viewer: Viewer, postId: string, body: string) {
  const actor = await assertInteractable(db, viewer, postId);
  assertWithinLimits(actor.id, "comment");
  const data = commentSchema.parse({ body });
  const policy = checkContent(data.body);
  const [c] = await db
    .insert(comments)
    .values({ postId, authorId: actor.id, body: data.body })
    .returning();
  if (policy.decision === "review") {
    await db.insert(moderationCases).values({
      targetType: "comment",
      targetId: c.id,
      trigger: "policy_check",
      priority: policy.priority,
      signals: policy.signals,
    });
  } else {
    // Flagged comments don't notify until reviewed (avoids delivering harassment).
    const [p] = await db.select({ authorId: posts.authorId }).from(posts).where(eq(posts.id, postId));
    if (p && p.authorId !== actor.id) {
      await notify(db, p.authorId, "comment", { postId, commentId: c.id, by: actor.handle });
    }
  }
  return c;
}

/** Comment author soft-deletes their own comment. Moderators use applyModeration instead. */
export async function deleteOwnComment(db: Db, viewer: Viewer, commentId: string) {
  const actor = requireActive(viewer);
  const [c] = await db.select().from(comments).where(eq(comments.id, commentId)).limit(1);
  if (!c || c.authorId !== actor.id || c.status === "deleted") throw new AppError("not_found");
  await db.update(comments).set({ status: "deleted" }).where(eq(comments.id, commentId));
  await audit(db, { actorId: actor.id, action: "comment.delete_own", targetType: "comment", targetId: commentId });
  return c.postId;
}

export async function listComments(db: Db, viewer: Viewer, postId: string) {
  await getPost(db, viewer, postId); // enforces visibility
  return db
    .select({
      id: comments.id,
      body: comments.body,
      createdAt: comments.createdAt,
      authorHandle: profiles.handle,
      authorName: profiles.displayName,
      authorId: comments.authorId,
      isSynthetic: comments.isSynthetic,
    })
    .from(comments)
    .innerJoin(profiles, eq(profiles.userId, comments.authorId))
    .where(and(eq(comments.postId, postId), eq(comments.status, "active")))
    .orderBy(comments.createdAt)
    .limit(200);
}

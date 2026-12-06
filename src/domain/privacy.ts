import { randomBytes } from "node:crypto";
import { and, eq, ne, or } from "drizzle-orm";
import type { Db } from "@/src/db/types";
import {
  bookmarks,
  comments,
  creatorImports,
  dataRequests,
  follows,
  notifications,
  posts,
  profiles,
  reactions,
  reports,
  sessions,
  users,
} from "@/src/db/schema";
import { AppError } from "@/src/lib/errors";
import { assertWithinLimits } from "@/src/safety/abuse";
import { audit } from "@/src/safety/audit";
import { requireActive, type Viewer } from "./actor";

export const EXPORT_FORMAT_VERSION = 1;
export const DELETED_DISPLAY_NAME = "已注销用户/Deleted user";

/**
 * Right of access (ADR-0012): everything Circle holds about the requester, as JSON.
 * Uses explicit column allow-lists — never `select()` on users/sessions — so secrets
 * (password hash, session hashes) and other users' PII can't leak by schema drift.
 */
export async function exportMyData(db: Db, viewer: Viewer) {
  const actor = requireActive(viewer);
  assertWithinLimits(actor.id, "data_request");
  const uid = actor.id;

  const [account] = await db
    .select({ id: users.id, email: users.email, locale: users.locale, role: users.role, status: users.status, createdAt: users.createdAt })
    .from(users)
    .where(eq(users.id, uid));
  if (!account) throw new AppError("not_found");

  const [profile] = await db
    .select({ handle: profiles.handle, displayName: profiles.displayName, bio: profiles.bio, city: profiles.city, interests: profiles.interests })
    .from(profiles)
    .where(eq(profiles.userId, uid));

  const myPosts = await db
    .select({
      id: posts.id,
      channel: posts.channel,
      title: posts.title,
      body: posts.body,
      locale: posts.locale,
      city: posts.city,
      eventStartsAt: posts.eventStartsAt,
      eventEndsAt: posts.eventEndsAt,
      visibility: posts.visibility,
      status: posts.status,
      tags: posts.tags,
      origin: posts.origin,
      originalUrl: posts.originalUrl,
      createdAt: posts.createdAt,
      editedAt: posts.editedAt,
    })
    .from(posts)
    .where(and(eq(posts.authorId, uid), ne(posts.status, "deleted")));

  const myComments = await db
    .select({ id: comments.id, postId: comments.postId, body: comments.body, status: comments.status, createdAt: comments.createdAt })
    .from(comments)
    .where(and(eq(comments.authorId, uid), ne(comments.status, "deleted")));

  const myBookmarks = await db
    .select({ postId: bookmarks.postId, createdAt: bookmarks.createdAt })
    .from(bookmarks)
    .where(eq(bookmarks.userId, uid));

  // Follow graph: handles only (public info), never the other user's email or account data.
  const following = await db
    .select({ handle: profiles.handle, createdAt: follows.createdAt })
    .from(follows)
    .innerJoin(profiles, eq(profiles.userId, follows.followeeId))
    .where(eq(follows.followerId, uid));
  const followers = await db
    .select({ handle: profiles.handle, createdAt: follows.createdAt })
    .from(follows)
    .innerJoin(profiles, eq(profiles.userId, follows.followerId))
    .where(eq(follows.followeeId, uid));

  // Reports the user filed: their own reason/status only — no case internals, no target owner data.
  const myReports = await db
    .select({ id: reports.id, targetType: reports.targetType, reason: reports.reason, status: reports.status, createdAt: reports.createdAt })
    .from(reports)
    .where(eq(reports.reporterId, uid));

  const myImports = await db
    .select({
      id: creatorImports.id,
      platform: creatorImports.platform,
      originalUrl: creatorImports.originalUrl,
      consentAt: creatorImports.consentAt,
      consentVersion: creatorImports.consentVersion,
      status: creatorImports.status,
      postId: creatorImports.postId,
      createdAt: creatorImports.createdAt,
      withdrawnAt: creatorImports.withdrawnAt,
    })
    .from(creatorImports)
    .where(eq(creatorImports.userId, uid));

  const myNotifications = await db
    .select({ id: notifications.id, kind: notifications.kind, payload: notifications.payload, readAt: notifications.readAt, createdAt: notifications.createdAt })
    .from(notifications)
    .where(eq(notifications.userId, uid));

  const now = new Date();
  const [req] = await db
    .insert(dataRequests)
    .values({ userId: uid, kind: "export", status: "completed", completedAt: now })
    .returning({ id: dataRequests.id });

  const myRequests = await db
    .select({ id: dataRequests.id, kind: dataRequests.kind, status: dataRequests.status, createdAt: dataRequests.createdAt, completedAt: dataRequests.completedAt })
    .from(dataRequests)
    .where(eq(dataRequests.userId, uid));

  return {
    format: "b-side-circle/export",
    version: EXPORT_FORMAT_VERSION,
    generatedAt: now.toISOString(),
    requestId: req.id,
    account,
    profile: profile ?? null,
    posts: myPosts,
    comments: myComments,
    bookmarks: myBookmarks,
    follows: { following, followers },
    reports: myReports,
    creatorImports: myImports,
    notifications: myNotifications,
    dataRequests: myRequests,
  };
}

export type DataExport = Awaited<ReturnType<typeof exportMyData>>;

/**
 * Right to deletion (ADR-0012). Irreversible: scrubs PII, hides all content and
 * removes personal relations. Moderation records and audit logs are retained
 * (legal/safety obligations); they reference the opaque user id only.
 */
export async function deleteMyAccount(db: Db, viewer: Viewer, confirmation: string) {
  const actor = requireActive(viewer);
  if (confirmation.trim() !== actor.handle) throw new AppError("invalid", "confirmation_mismatch");
  assertWithinLimits(actor.id, "data_request");
  const uid = actor.id;
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({
        status: "deleted",
        email: `deleted+${uid}@deleted.invalid`,
        // Not a valid "scrypt$salt$hash" string, so verifyPassword can never succeed.
        passwordHash: `!deleted!${randomBytes(16).toString("hex")}`,
      })
      .where(eq(users.id, uid));
    await tx
      .update(profiles)
      .set({ displayName: DELETED_DISPLAY_NAME, bio: "", city: null, interests: [] })
      .where(eq(profiles.userId, uid));
    await tx.update(posts).set({ status: "deleted", embedding: null }).where(eq(posts.authorId, uid));
    await tx.update(comments).set({ status: "deleted" }).where(eq(comments.authorId, uid));
    await tx.delete(sessions).where(eq(sessions.userId, uid));
    await tx.delete(bookmarks).where(eq(bookmarks.userId, uid));
    await tx.delete(follows).where(or(eq(follows.followerId, uid), eq(follows.followeeId, uid)));
    await tx.delete(reactions).where(eq(reactions.userId, uid));
    await tx.delete(notifications).where(eq(notifications.userId, uid));
    await tx.insert(dataRequests).values({ userId: uid, kind: "delete", status: "completed", completedAt: now });
    await audit(tx, { actorId: uid, action: "account.delete", targetType: "user", targetId: uid });
  });
}

import { and, desc, eq, isNull, lt, sql } from "drizzle-orm";
import type { Db } from "@/src/db/types";
import { notifications } from "@/src/db/schema";
import { requireActive, type Viewer } from "./actor";

/** A viewer's own notifications, newest first (only ever their own rows). */
export async function listNotifications(db: Db, viewer: Viewer, opts: { before?: Date; limit?: number } = {}) {
  const actor = requireActive(viewer);
  const conds = [eq(notifications.userId, actor.id)];
  if (opts.before) conds.push(lt(notifications.createdAt, opts.before));
  const rows = await db
    .select()
    .from(notifications)
    .where(and(...conds))
    .orderBy(desc(notifications.createdAt))
    .limit(Math.min(opts.limit ?? 30, 100));
  return rows.map((r) => ({ ...r, payload: (r.payload ?? {}) as Record<string, string | undefined> }));
}

export async function unreadCount(db: Db, viewer: Viewer): Promise<number> {
  if (!viewer) return 0;
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(eq(notifications.userId, viewer.id), isNull(notifications.readAt)));
  return row?.n ?? 0;
}

export async function markAllRead(db: Db, viewer: Viewer) {
  const actor = requireActive(viewer);
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, actor.id), isNull(notifications.readAt)));
}

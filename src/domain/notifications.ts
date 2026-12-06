import type { Db } from "@/src/db/types";
import { notifications } from "@/src/db/schema";

export type NotificationKind = (typeof notifications.$inferInsert)["kind"];

/** Shared helper — any module may notify a user. Payload: ids + short labels only. */
export async function notify(db: Db, userId: string, kind: NotificationKind, payload: Record<string, unknown> = {}) {
  await db.insert(notifications).values({ userId, kind, payload });
}

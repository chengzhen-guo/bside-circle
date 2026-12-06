/**
 * Source removal requests (CLAUDE.md §5 "删除请求和来源失效流程", ADR-0011).
 * Anyone — typically an external author — can ask Circle to stop showing external
 * content. Moderators resolve requests; "done" purges matching cached external results.
 */
import { and, desc, eq, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/src/db/types";
import { externalResults, sourceDeletionRequests } from "@/src/db/schema";
import { requireModerator, type Viewer } from "@/src/domain/actor";
import { AppError } from "@/src/lib/errors";
import { rateLimit } from "@/src/lib/rate-limit";
import { audit } from "@/src/safety/audit";
import { safeExternalUrl } from "./sanitize";

const requestSchema = z.object({
  source: z
    .string()
    .trim()
    .toLowerCase()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9][a-z0-9._-]*$/),
  originalUrl: z.string().trim().min(1).max(2000),
  externalId: z.string().trim().max(200).optional().nullable(),
  requesterEmail: z
    .union([z.literal(""), z.email().max(200)])
    .optional()
    .nullable()
    .transform((v) => (v ? v : null)),
});
export type RemovalRequestInput = z.input<typeof requestSchema>;

/** Public (no login). Rate-limited per client key: 5 requests / hour. */
export async function createRemovalRequest(db: Db, input: RemovalRequestInput, clientKey: string) {
  if (!rateLimit(`source_removal:${clientKey}`, 5, 60 * 60_000)) throw new AppError("rate_limited");
  const data = requestSchema.parse(input);
  const originalUrl = safeExternalUrl(data.originalUrl);
  if (!originalUrl) throw new AppError("invalid", "url");
  const [row] = await db
    .insert(sourceDeletionRequests)
    .values({
      source: data.source,
      originalUrl,
      externalId: data.externalId || null,
      requesterEmail: data.requesterEmail,
    })
    .returning();
  await audit(db, {
    actorId: null,
    action: "source_removal.request",
    targetType: "source_deletion_request",
    targetId: row.id,
    metadata: { source: row.source },
  });
  return row;
}

export async function listOpenRemovalRequests(db: Db, viewer: Viewer) {
  requireModerator(viewer);
  return db
    .select()
    .from(sourceDeletionRequests)
    .where(eq(sourceDeletionRequests.status, "open"))
    .orderBy(desc(sourceDeletionRequests.createdAt))
    .limit(100);
}

/** Resolve a request. `done` deletes matching cached external results (by externalId or original URL). */
export async function resolveRemovalRequest(
  db: Db,
  viewer: Viewer,
  id: string,
  decision: "done" | "rejected",
) {
  const actor = requireModerator(viewer);
  if (decision !== "done" && decision !== "rejected") throw new AppError("invalid", "decision");
  const [req] = await db.select().from(sourceDeletionRequests).where(eq(sourceDeletionRequests.id, id)).limit(1);
  if (!req) throw new AppError("not_found");
  if (req.status !== "open") throw new AppError("conflict", "already_resolved");

  let purged = 0;
  if (decision === "done") {
    const match: SQL[] = [];
    if (req.externalId) match.push(eq(externalResults.externalId, req.externalId));
    if (req.originalUrl) match.push(sql`${externalResults.payload}->>'originalUrl' = ${req.originalUrl}`);
    if (match.length) {
      const deleted = await db
        .delete(externalResults)
        .where(and(eq(externalResults.source, req.source), or(...match)))
        .returning({ id: externalResults.id });
      purged = deleted.length;
    }
  }
  const [updated] = await db
    .update(sourceDeletionRequests)
    .set({ status: decision, resolvedAt: new Date() })
    .where(eq(sourceDeletionRequests.id, id))
    .returning();
  await audit(db, {
    actorId: actor.id,
    action: `source_removal.${decision}`,
    targetType: "source_deletion_request",
    targetId: id,
    metadata: { source: req.source, purged },
  });
  return { request: updated, purged };
}

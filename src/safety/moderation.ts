import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/src/db/types";
import {
  appeals,
  comments,
  moderationActions,
  moderationCases,
  posts,
  reports,
  sessions,
  users,
} from "@/src/db/schema";
import { AppError } from "@/src/lib/errors";
import { requireActive, requireModerator, type Viewer } from "@/src/domain/actor";
import { notify } from "@/src/domain/notifications";
import { audit } from "./audit";
import { assertWithinLimits } from "./abuse";

export const REPORT_REASONS = [
  "spam",
  "commercial_solicitation",
  "illegal_transaction",
  "harassment",
  "scam",
  "exploitation",
  "minor_safety",
  "non_consensual_intimate",
  "privacy",
  "copyright",
  "other",
] as const;
const URGENT = new Set(["exploitation", "minor_safety", "non_consensual_intimate", "illegal_transaction"]);

export const reportSchema = z.object({
  targetType: z.enum(["post", "comment", "user"]),
  targetId: z.string().min(1).max(64),
  reason: z.enum(REPORT_REASONS),
  details: z.string().trim().max(1000).default(""),
});

/** File a report; attaches to (or opens) a moderation case for the target. */
export async function createReport(db: Db, viewer: Viewer, input: z.input<typeof reportSchema>) {
  const actor = requireActive(viewer);
  const data = reportSchema.parse(input);
  assertWithinLimits(actor.id, "report");
  const priority = URGENT.has(data.reason) ? "urgent" : "normal";

  let [kase] = await db
    .select()
    .from(moderationCases)
    .where(
      and(
        eq(moderationCases.targetType, data.targetType),
        eq(moderationCases.targetId, data.targetId),
        eq(moderationCases.status, "open"),
      ),
    )
    .limit(1);
  if (!kase) {
    [kase] = await db
      .insert(moderationCases)
      .values({ targetType: data.targetType, targetId: data.targetId, trigger: "report", priority, signals: [data.reason] })
      .returning();
  } else if (priority === "urgent" && kase.priority !== "urgent") {
    await db.update(moderationCases).set({ priority: "urgent" }).where(eq(moderationCases.id, kase.id));
  }
  const [report] = await db
    .insert(reports)
    .values({ ...data, reporterId: actor.id, caseId: kase.id })
    .returning();
  return report;
}

export type ModerationActionKind = (typeof moderationActions.$inferInsert)["action"];

/** Apply a moderator decision to a case target. Always audited. */
export async function applyModeration(
  db: Db,
  viewer: Viewer,
  input: { caseId?: string; targetType: "post" | "comment" | "user"; targetId: string; action: ModerationActionKind; reason?: string },
) {
  const mod = requireModerator(viewer);
  const { targetType, targetId, action } = input;

  if (targetType === "post") {
    const status =
      action === "approve" || action === "restore" ? "active" : action === "limit" ? "limited" : action === "remove" ? "removed" : null;
    if (status) {
      const patch: Partial<typeof posts.$inferInsert> = { status };
      await db.update(posts).set(patch).where(eq(posts.id, targetId));
    }
  } else if (targetType === "comment") {
    if (action === "remove" || action === "limit") await db.update(comments).set({ status: "removed" }).where(eq(comments.id, targetId));
    if (action === "restore" || action === "approve") await db.update(comments).set({ status: "active" }).where(eq(comments.id, targetId));
  }
  if (action === "suspend_user" || action === "ban_user" || action === "reinstate_user") {
    const userId = targetType === "user" ? targetId : await authorOf(db, targetType, targetId);
    if (!userId) throw new AppError("not_found");
    if (userId === mod.id) throw new AppError("invalid", "self_action");
    const status = action === "reinstate_user" ? "active" : action === "ban_user" ? "banned" : "suspended";
    await db.update(users).set({ status }).where(eq(users.id, userId));
    if (status !== "active") await db.delete(sessions).where(eq(sessions.userId, userId));
  }

  const [act] = await db
    .insert(moderationActions)
    .values({ caseId: input.caseId ?? null, actorId: mod.id, targetType, targetId, action, reason: input.reason ?? "" })
    .returning();

  if (input.caseId) {
    await db
      .update(moderationCases)
      .set({ status: "resolved", resolvedAt: new Date() })
      .where(eq(moderationCases.id, input.caseId));
    await db
      .update(reports)
      .set({ status: action === "dismiss" || action === "approve" ? "dismissed" : "actioned" })
      .where(eq(reports.caseId, input.caseId));
  }
  await audit(db, {
    actorId: mod.id,
    action: `moderation.${action}`,
    targetType,
    targetId,
    metadata: { caseId: input.caseId, reason: input.reason },
  });
  // Tell the content owner (ids + action label only; never the report details or reporter).
  if (action !== "dismiss") {
    const ownerId = targetType === "user" ? targetId : await authorOf(db, targetType, targetId);
    if (ownerId && ownerId !== mod.id) {
      await notify(db, ownerId, "moderation", { actionId: act.id, action, targetType, targetId });
    }
  }
  return act;
}

async function authorOf(db: Db, type: "post" | "comment", id: string) {
  if (type === "post") return (await db.select({ a: posts.authorId }).from(posts).where(eq(posts.id, id)))[0]?.a;
  return (await db.select({ a: comments.authorId }).from(comments).where(eq(comments.id, id)))[0]?.a;
}

export async function listOpenCases(db: Db, viewer: Viewer) {
  requireModerator(viewer);
  const cases = await db
    .select()
    .from(moderationCases)
    .where(eq(moderationCases.status, "open"))
    .orderBy(desc(moderationCases.priority), desc(moderationCases.createdAt))
    .limit(100);
  const out = [];
  for (const c of cases) {
    const caseReports = await db.select().from(reports).where(eq(reports.caseId, c.id));
    let preview: { title?: string; body: string; status?: string } | null = null;
    if (c.targetType === "post") {
      const [p] = await db.select().from(posts).where(eq(posts.id, c.targetId));
      if (p) preview = { title: p.title, body: p.body.slice(0, 300), status: p.status };
    } else if (c.targetType === "comment") {
      const [cm] = await db.select().from(comments).where(eq(comments.id, c.targetId));
      if (cm) preview = { body: cm.body.slice(0, 300), status: cm.status };
    }
    out.push({ ...c, reports: caseReports, preview });
  }
  // urgent first regardless of enum sort order
  const rank = { urgent: 0, normal: 1, low: 2 } as const;
  return out.sort((a, b) => rank[a.priority] - rank[b.priority]);
}

/* ───────────────────────── Appeals ───────────────────────── */

export async function createAppeal(db: Db, viewer: Viewer, actionId: string, statement: string) {
  const actor = requireActive(viewer);
  const [act] = await db.select().from(moderationActions).where(eq(moderationActions.id, actionId));
  if (!act) throw new AppError("not_found");
  const owner =
    act.targetType === "user" ? act.targetId : await authorOf(db, act.targetType as "post" | "comment", act.targetId);
  if (owner !== actor.id) throw new AppError("forbidden");
  const text = z.string().trim().min(5).max(2000).parse(statement);
  const [dup] = await db
    .select({ id: appeals.id })
    .from(appeals)
    .where(and(eq(appeals.actionId, actionId), eq(appeals.appellantId, actor.id), eq(appeals.status, "open")));
  if (dup) throw new AppError("conflict", "appeal_open");
  const [ap] = await db.insert(appeals).values({ actionId, appellantId: actor.id, statement: text }).returning();
  return ap;
}

/** The moderation action as seen by its affected owner (for the appeal form). */
export async function getActionForOwner(db: Db, viewer: Viewer, actionId: string) {
  const actor = requireActive(viewer);
  const [act] = await db.select().from(moderationActions).where(eq(moderationActions.id, actionId));
  if (!act) throw new AppError("not_found");
  const owner =
    act.targetType === "user" ? act.targetId : await authorOf(db, act.targetType as "post" | "comment", act.targetId);
  if (owner !== actor.id) throw new AppError("not_found");
  const [open] = await db
    .select({ id: appeals.id })
    .from(appeals)
    .where(and(eq(appeals.actionId, actionId), eq(appeals.appellantId, actor.id), eq(appeals.status, "open")));
  return { id: act.id, action: act.action, targetType: act.targetType, targetId: act.targetId, createdAt: act.createdAt, hasOpenAppeal: !!open };
}

export async function resolveAppeal(db: Db, viewer: Viewer, appealId: string, outcome: "upheld" | "overturned") {
  const mod = requireModerator(viewer);
  const [ap] = await db.select().from(appeals).where(eq(appeals.id, appealId));
  if (!ap || ap.status !== "open") throw new AppError("not_found");
  const [act] = await db.select().from(moderationActions).where(eq(moderationActions.id, ap.actionId));
  if (act.actorId === mod.id) throw new AppError("forbidden", "reviewer_must_differ");
  await db.update(appeals).set({ status: outcome, resolvedAt: new Date() }).where(eq(appeals.id, appealId));
  if (outcome === "overturned") {
    const reverse: ModerationActionKind =
      act.targetType === "user" ? "reinstate_user" : "restore";
    await applyModeration(db, mod, { targetType: act.targetType, targetId: act.targetId, action: reverse, reason: `appeal ${appealId}` });
  }
  await audit(db, { actorId: mod.id, action: `appeal.${outcome}`, targetType: "appeal", targetId: appealId });
  await notify(db, ap.appellantId, "appeal", { appealId, actionId: ap.actionId, outcome });
}

/** Moderator queue of open appeals with the original action (for a reviewer ≠ original moderator). */
export async function listOpenAppeals(db: Db, viewer: Viewer) {
  requireModerator(viewer);
  return db
    .select({
      id: appeals.id,
      statement: appeals.statement,
      createdAt: appeals.createdAt,
      actionId: moderationActions.id,
      action: moderationActions.action,
      targetType: moderationActions.targetType,
      targetId: moderationActions.targetId,
      originalModeratorId: moderationActions.actorId,
    })
    .from(appeals)
    .innerJoin(moderationActions, eq(moderationActions.id, appeals.actionId))
    .where(eq(appeals.status, "open"))
    .orderBy(appeals.createdAt)
    .limit(100);
}

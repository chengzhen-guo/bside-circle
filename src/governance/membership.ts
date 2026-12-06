/**
 * Cooperative membership module (ADR-0008). Disabled unless FEATURE_MEMBERSHIP=true.
 * Registered account ≠ cooperative member. A member row only exists after an approval
 * recorded by someone holding an authorized organization role, with an authority reference.
 * The legal approval procedure must be confirmed by Ontario co-op counsel before launch.
 */
import { and, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "@/src/db/types";
import {
  agreementAcceptances,
  cooperativeMembers,
  legalDocuments,
  membershipApplications,
  membershipApprovals,
  organizationRoles,
  organizations,
  profiles,
} from "@/src/db/schema";
import { AppError } from "@/src/lib/errors";
import { flags } from "@/src/lib/flags";
import { requireActive, type Viewer } from "@/src/domain/actor";
import { audit } from "@/src/safety/audit";

const REVIEWER_ROLES = ["owner", "admin", "membership_reviewer"] as const;

function assertEnabled(enabled?: boolean) {
  if (!(enabled ?? flags.membership)) throw new AppError("feature_disabled", "membership");
}

export async function hasOrgRole(db: Db, userId: string, organizationId: string, roles: readonly string[]) {
  const rows = await db
    .select()
    .from(organizationRoles)
    .where(
      and(
        eq(organizationRoles.userId, userId),
        eq(organizationRoles.organizationId, organizationId),
        inArray(organizationRoles.role, roles as unknown as (typeof organizationRoles.$inferSelect)["role"][]),
      ),
    );
  return rows.length > 0;
}

interface Opt {
  enabled?: boolean;
}

export async function startApplication(db: Db, viewer: Viewer, organizationId: string, statement: string, o: Opt = {}) {
  assertEnabled(o.enabled);
  const actor = requireActive(viewer);
  const [app] = await db
    .insert(membershipApplications)
    .values({ organizationId, userId: actor.id, statement: statement.slice(0, 2000) })
    .returning();
  return app;
}

/** Submit requires explicit acceptance of every current required document version. */
export async function submitApplication(
  db: Db,
  viewer: Viewer,
  applicationId: string,
  acceptedDocumentIds: string[],
  o: Opt = {},
) {
  assertEnabled(o.enabled);
  const actor = requireActive(viewer);
  const [app] = await db.select().from(membershipApplications).where(eq(membershipApplications.id, applicationId));
  if (!app || app.userId !== actor.id) throw new AppError("not_found");
  if (app.status !== "draft") throw new AppError("invalid", "not_draft");

  const required = await db
    .select()
    .from(legalDocuments)
    .where(
      and(
        eq(legalDocuments.organizationId, app.organizationId),
        inArray(legalDocuments.kind, ["membership_application", "bylaws", "member_agreement", "privacy"]),
      ),
    );
  if (required.length === 0) throw new AppError("invalid", "no_legal_documents");
  const missing = required.filter((d) => !acceptedDocumentIds.includes(d.id));
  if (missing.length) throw new AppError("invalid", "documents_not_accepted", missing.map((d) => d.kind));

  for (const d of required) {
    await db.insert(agreementAcceptances).values({ userId: actor.id, applicationId, documentId: d.id });
  }
  await db
    .update(membershipApplications)
    .set({ status: "pending_review", submittedAt: new Date() })
    .where(eq(membershipApplications.id, applicationId));
}

export async function decideApplication(
  db: Db,
  viewer: Viewer,
  applicationId: string,
  decision: "approve" | "reject",
  authorityRef: string,
  o: Opt = {},
) {
  assertEnabled(o.enabled);
  const actor = requireActive(viewer);
  const [app] = await db.select().from(membershipApplications).where(eq(membershipApplications.id, applicationId));
  if (!app) throw new AppError("not_found");
  if (app.status !== "pending_review") throw new AppError("invalid", "not_pending");
  if (app.userId === actor.id) throw new AppError("forbidden", "self_approval");
  if (!(await hasOrgRole(db, actor.id, app.organizationId, REVIEWER_ROLES))) throw new AppError("forbidden");
  if (authorityRef.trim().length < 3) throw new AppError("invalid", "authority_ref_required");

  const [approval] = await db
    .insert(membershipApprovals)
    .values({ applicationId, approverId: actor.id, decision, authorityRef })
    .returning();
  await db
    .update(membershipApplications)
    .set({ status: decision === "approve" ? "approved" : "rejected" })
    .where(eq(membershipApplications.id, applicationId));
  if (decision === "approve") {
    await db.insert(cooperativeMembers).values({
      organizationId: app.organizationId,
      userId: app.userId,
      applicationId,
      approvalId: approval.id,
    });
  }
  await audit(db, {
    actorId: actor.id,
    organizationId: app.organizationId,
    action: `membership.${decision}`,
    targetType: "membership_application",
    targetId: applicationId,
    metadata: { authorityRef },
  });
}

/** True only for an active member row backed by a recorded approval. */
export async function isCooperativeMember(db: Db, userId: string, organizationId: string) {
  const rows = await db
    .select({ id: cooperativeMembers.id })
    .from(cooperativeMembers)
    .innerJoin(membershipApprovals, eq(membershipApprovals.id, cooperativeMembers.approvalId))
    .where(
      and(
        eq(cooperativeMembers.userId, userId),
        eq(cooperativeMembers.organizationId, organizationId),
        eq(cooperativeMembers.status, "active"),
        eq(membershipApprovals.decision, "approve"),
      ),
    );
  return rows.length > 0;
}

/* ───────────────────────── Read models for the Member Centre UI ───────────────────────── */

export async function getCoop(db: Db) {
  const [org] = await db.select().from(organizations).where(eq(organizations.type, "community_coop")).limit(1);
  return org ?? null;
}

export async function listRequiredDocuments(db: Db, organizationId: string) {
  return db
    .select()
    .from(legalDocuments)
    .where(eq(legalDocuments.organizationId, organizationId))
    .orderBy(legalDocuments.kind);
}

export async function myMembershipStatus(db: Db, viewer: Viewer, organizationId: string, o: Opt = {}) {
  assertEnabled(o.enabled);
  const actor = requireActive(viewer);
  const apps = await db
    .select()
    .from(membershipApplications)
    .where(and(eq(membershipApplications.userId, actor.id), eq(membershipApplications.organizationId, organizationId)))
    .orderBy(desc(membershipApplications.createdAt));
  return { member: await isCooperativeMember(db, actor.id, organizationId), applications: apps };
}

export async function listPendingApplications(db: Db, viewer: Viewer, organizationId: string, o: Opt = {}) {
  assertEnabled(o.enabled);
  const actor = requireActive(viewer);
  if (!(await hasOrgRole(db, actor.id, organizationId, REVIEWER_ROLES))) throw new AppError("forbidden");
  return db
    .select({
      id: membershipApplications.id,
      statement: membershipApplications.statement,
      submittedAt: membershipApplications.submittedAt,
      handle: profiles.handle,
      displayName: profiles.displayName,
    })
    .from(membershipApplications)
    .innerJoin(profiles, eq(profiles.userId, membershipApplications.userId))
    .where(and(eq(membershipApplications.organizationId, organizationId), eq(membershipApplications.status, "pending_review")))
    .orderBy(membershipApplications.submittedAt);
}

/** Placeholder DRAFT documents so the flow can be exercised. Content must be replaced after legal review. */
export async function seedDraftLegalDocuments(db: Db, organizationId: string) {
  const kinds = ["membership_application", "bylaws", "member_agreement", "privacy"] as const;
  for (const kind of kinds) {
    for (const locale of ["zh-CN"] as const) {
      await db
        .insert(legalDocuments)
        .values({ organizationId, kind, version: "draft-0", locale, contentHash: `draft-0-${kind}`, url: null })
        .onConflictDoNothing();
    }
  }
}

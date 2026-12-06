/**
 * Drizzle schema — single source of truth for the database.
 * Conventions: text UUID primary keys, timestamptz in UTC, soft-delete via status columns.
 * See docs/adr/0002, 0007, 0008.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  vector,
} from "drizzle-orm/pg-core";

export const EMBEDDING_DIM = 256;

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/* ───────────────────────────── Identity ───────────────────────────── */

export const users = pgTable(
  "users",
  {
    id: id(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    /** Platform role (separate from organization roles). */
    role: text("role", { enum: ["user", "moderator", "admin"] })
      .notNull()
      .default("user"),
    /** Account status — independent from cooperative membership status. */
    status: text("status", { enum: ["active", "suspended", "banned", "deleted"] })
      .notNull()
      .default("active"),
    locale: text("locale", { enum: ["zh-CN", "en-CA"] }).notNull().default("zh-CN"),
    isSynthetic: boolean("is_synthetic").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("users_email_uq").on(t.email)],
);

export const profiles = pgTable(
  "profiles",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    handle: text("handle").notNull(),
    displayName: text("display_name").notNull(),
    bio: text("bio").notNull().default(""),
    /** Coarse area only (e.g. "Markham"). Never a precise address. */
    city: text("city"),
    interests: text("interests").array().notNull().default(sql`ARRAY[]::text[]`),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("profiles_handle_uq").on(t.handle)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** SHA-256 of the session token; the raw token only lives in the cookie. */
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("sessions_token_uq").on(t.tokenHash), index("sessions_user_idx").on(t.userId)],
);

/* ─────────────────────────── Organizations ─────────────────────────── */

export const organizations = pgTable(
  "organizations",
  {
    id: id(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    type: text("type", { enum: ["community_coop", "tech_company", "partner_community"] }).notNull(),
    /** Proposed vs legally registered — never claim registration before it happens. */
    legalStatus: text("legal_status", { enum: ["proposed", "registered", "dissolved"] })
      .notNull()
      .default("proposed"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("organizations_slug_uq").on(t.slug)],
);

export const organizationRoles = pgTable(
  "organization_roles",
  {
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role", {
      enum: ["owner", "admin", "moderator", "membership_reviewer", "member", "contractor"],
    }).notNull(),
    grantedBy: text("granted_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.userId, t.role] })],
);

/* ───────────────────────────── Content ───────────────────────────── */

export const CHANNELS = [
  "lifestyle",
  "companions",
  "connections",
  "showcase",
  "side-projects",
  "discussion",
] as const;
export type Channel = (typeof CHANNELS)[number];

export const posts = pgTable(
  "posts",
  {
    id: id(),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id),
    organizationId: text("organization_id").references(() => organizations.id),
    channel: text("channel", { enum: CHANNELS }).notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    locale: text("locale", { enum: ["zh-CN", "en-CA"] }).notNull().default("zh-CN"),
    /** Coarse area only. */
    city: text("city"),
    /** Optional event window for invitations / activities. */
    eventStartsAt: timestamp("event_starts_at", { withTimezone: true }),
    eventEndsAt: timestamp("event_ends_at", { withTimezone: true }),
    visibility: text("visibility", { enum: ["public", "members", "private"] })
      .notNull()
      .default("public"),
    /**
     * active   – normal
     * pending  – held for moderation review
     * limited  – hidden from feed/search, visible to author & moderators
     * removed  – moderation removal
     * deleted  – author deletion (soft)
     */
    status: text("status", { enum: ["active", "pending", "limited", "removed", "deleted"] })
      .notNull()
      .default("active"),
    tags: text("tags").array().notNull().default(sql`ARRAY[]::text[]`),
    /** Provenance: native post, or imported by its own creator with consent. */
    origin: text("origin", { enum: ["native", "creator_import", "ai_draft"] })
      .notNull()
      .default("native"),
    originalUrl: text("original_url"),
    isSynthetic: boolean("is_synthetic").notNull().default(false),
    embedding: vector("embedding", { dimensions: EMBEDDING_DIM }),
    /** Set when the author edits title/body after publishing. */
    editedAt: timestamp("edited_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("posts_feed_idx").on(t.status, t.visibility, t.createdAt),
    index("posts_channel_idx").on(t.channel, t.createdAt),
    index("posts_author_idx").on(t.authorId),
  ],
);

export const comments = pgTable(
  "comments",
  {
    id: id(),
    postId: text("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id),
    body: text("body").notNull(),
    status: text("status", { enum: ["active", "removed", "deleted"] }).notNull().default("active"),
    isSynthetic: boolean("is_synthetic").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("comments_post_idx").on(t.postId, t.createdAt)],
);

export const reactions = pgTable(
  "reactions",
  {
    postId: text("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["like"] }).notNull().default("like"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.postId, t.userId, t.kind] })],
);

export const bookmarks = pgTable(
  "bookmarks",
  {
    postId: text("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.postId, t.userId] })],
);

export const follows = pgTable(
  "follows",
  {
    followerId: text("follower_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    followeeId: text("followee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.followerId, t.followeeId] })],
);

/* ───────────────────────── Sources / Discovery ───────────────────────── */

export const sourcePolicies = pgTable("source_policies", {
  id: id(),
  /** Connector id, e.g. "mock-events". */
  source: text("source").notNull().unique(),
  displayName: text("display_name").notNull(),
  approvalStatus: text("approval_status", { enum: ["pending", "approved", "revoked"] })
    .notNull()
    .default("pending"),
  allowedUses: text("allowed_uses").array().notNull().default(sql`ARRAY[]::text[]`),
  retentionSeconds: integer("retention_seconds"),
  termsReviewedAt: timestamp("terms_reviewed_at", { withTimezone: true }),
  attributionRequired: boolean("attribution_required").notNull().default(true),
  /** 0..100 reliability prior used by the ranker. */
  reliability: integer("reliability_pct").notNull().default(50),
  notes: text("notes").notNull().default(""),
  updatedAt: updatedAt(),
});

/** Only populated when a policy allows `cache`; purged on revoke/expiry/deletion request. */
export const externalResults = pgTable(
  "external_results",
  {
    id: id(),
    source: text("source").notNull(),
    externalId: text("external_id").notNull(),
    policyId: text("policy_id")
      .notNull()
      .references(() => sourcePolicies.id, { onDelete: "cascade" }),
    payload: jsonb("payload").notNull(),
    lastVerifiedAt: timestamp("last_verified_at", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("external_results_src_uq").on(t.source, t.externalId)],
);

export const sourceDeletionRequests = pgTable("source_deletion_requests", {
  id: id(),
  source: text("source").notNull(),
  externalId: text("external_id"),
  originalUrl: text("original_url"),
  requesterEmail: text("requester_email"),
  status: text("status", { enum: ["open", "done", "rejected"] }).notNull().default("open"),
  createdAt: createdAt(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
});

export const searchEvents = pgTable("search_events", {
  id: id(),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  surface: text("surface", { enum: ["classic", "ai"] }).notNull(),
  /** Structured intent only — not the raw conversation. */
  intent: jsonb("intent"),
  nativeCount: integer("native_count").notNull().default(0),
  externalCount: integer("external_count").notNull().default(0),
  zeroResult: boolean("zero_result").notNull().default(false),
  refusedSources: text("refused_sources").array().notNull().default(sql`ARRAY[]::text[]`),
  latencyMs: integer("latency_ms").notNull().default(0),
  modelCostMicros: integer("model_cost_micros").notNull().default(0),
  createdAt: createdAt(),
});

/* ───────────────────────────── AI ───────────────────────────── */

export const aiConversations = pgTable("ai_conversations", {
  id: id(),
  userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
  /** Messages are deleted after this time (retention). */
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
});

export const aiMessages = pgTable("ai_messages", {
  id: id(),
  conversationId: text("conversation_id")
    .notNull()
    .references(() => aiConversations.id, { onDelete: "cascade" }),
  role: text("role", { enum: ["user", "assistant"] }).notNull(),
  content: text("content").notNull(),
  createdAt: createdAt(),
});

export const aiToolRuns = pgTable("ai_tool_runs", {
  id: id(),
  conversationId: text("conversation_id").references(() => aiConversations.id, {
    onDelete: "cascade",
  }),
  tool: text("tool").notNull(),
  status: text("status", { enum: ["ok", "refused", "error", "timeout"] }).notNull(),
  latencyMs: integer("latency_ms").notNull().default(0),
  detail: jsonb("detail"),
  createdAt: createdAt(),
});

/* ─────────────────────────── Trust & Safety ─────────────────────────── */

export const reports = pgTable(
  "reports",
  {
    id: id(),
    reporterId: text("reporter_id").references(() => users.id, { onDelete: "set null" }),
    targetType: text("target_type", { enum: ["post", "comment", "user"] }).notNull(),
    targetId: text("target_id").notNull(),
    reason: text("reason", {
      enum: [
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
      ],
    }).notNull(),
    details: text("details").notNull().default(""),
    status: text("status", { enum: ["open", "actioned", "dismissed"] }).notNull().default("open"),
    caseId: text("case_id"),
    createdAt: createdAt(),
  },
  (t) => [index("reports_status_idx").on(t.status, t.createdAt)],
);

export const moderationCases = pgTable("moderation_cases", {
  id: id(),
  targetType: text("target_type", { enum: ["post", "comment", "user"] }).notNull(),
  targetId: text("target_id").notNull(),
  /** Where the case came from: user report or automated policy check. */
  trigger: text("trigger", { enum: ["report", "policy_check"] }).notNull(),
  priority: text("priority", { enum: ["low", "normal", "urgent"] }).notNull().default("normal"),
  status: text("status", { enum: ["open", "resolved"] }).notNull().default("open"),
  signals: text("signals").array().notNull().default(sql`ARRAY[]::text[]`),
  createdAt: createdAt(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
});

export const moderationActions = pgTable("moderation_actions", {
  id: id(),
  caseId: text("case_id").references(() => moderationCases.id, { onDelete: "set null" }),
  actorId: text("actor_id")
    .notNull()
    .references(() => users.id),
  targetType: text("target_type", { enum: ["post", "comment", "user"] }).notNull(),
  targetId: text("target_id").notNull(),
  action: text("action", {
    enum: ["dismiss", "approve", "limit", "remove", "restore", "suspend_user", "ban_user", "reinstate_user"],
  }).notNull(),
  reason: text("reason").notNull().default(""),
  createdAt: createdAt(),
});

export const appeals = pgTable("appeals", {
  id: id(),
  actionId: text("action_id")
    .notNull()
    .references(() => moderationActions.id),
  appellantId: text("appellant_id")
    .notNull()
    .references(() => users.id),
  statement: text("statement").notNull(),
  status: text("status", { enum: ["open", "upheld", "overturned"] }).notNull().default("open"),
  createdAt: createdAt(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
});

/** Append-only. Every admin / moderator / governance action writes here. */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: id(),
    actorId: text("actor_id").references(() => users.id, { onDelete: "set null" }),
    organizationId: text("organization_id"),
    action: text("action").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    metadata: jsonb("metadata"),
    createdAt: createdAt(),
  },
  (t) => [index("audit_logs_created_idx").on(t.createdAt)],
);

/* ─────────────────────── Cooperative membership (flagged) ─────────────────────── */

export const legalDocuments = pgTable(
  "legal_documents",
  {
    id: id(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id),
    kind: text("kind", {
      enum: ["membership_application", "bylaws", "member_agreement", "fees", "privacy", "terms"],
    }).notNull(),
    version: text("version").notNull(),
    locale: text("locale", { enum: ["zh-CN", "en-CA"] }).notNull(),
    contentHash: text("content_hash").notNull(),
    url: text("url"),
    effectiveAt: timestamp("effective_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("legal_documents_uq").on(t.organizationId, t.kind, t.version, t.locale)],
);

export const membershipApplications = pgTable("membership_applications", {
  id: id(),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organizations.id),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  status: text("status", {
    enum: ["draft", "pending_review", "approved", "rejected", "withdrawn"],
  })
    .notNull()
    .default("draft"),
  statement: text("statement").notNull().default(""),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const agreementAcceptances = pgTable("agreement_acceptances", {
  id: id(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  applicationId: text("application_id").references(() => membershipApplications.id),
  documentId: text("document_id")
    .notNull()
    .references(() => legalDocuments.id),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
  /** Minimal evidence: hashed IP + user agent, never raw. */
  evidence: jsonb("evidence"),
});

export const membershipApprovals = pgTable("membership_approvals", {
  id: id(),
  applicationId: text("application_id")
    .notNull()
    .references(() => membershipApplications.id),
  approverId: text("approver_id")
    .notNull()
    .references(() => users.id),
  decision: text("decision", { enum: ["approve", "reject"] }).notNull(),
  /** Reference to the board resolution / authority under which this was decided. */
  authorityRef: text("authority_ref").notNull(),
  createdAt: createdAt(),
});

export const cooperativeMembers = pgTable(
  "cooperative_members",
  {
    id: id(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    applicationId: text("application_id")
      .notNull()
      .references(() => membershipApplications.id),
    approvalId: text("approval_id")
      .notNull()
      .references(() => membershipApprovals.id),
    status: text("status", { enum: ["active", "withdrawn", "terminated"] })
      .notNull()
      .default("active"),
    activatedAt: timestamp("activated_at", { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("cooperative_members_uq").on(t.organizationId, t.userId)],
);

/* ─────────────────────── Sprint 2 (2026-12-06) shared tables ─────────────────────── */

/** In-app notifications (no email/push in MVP). */
export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["comment", "moderation", "appeal", "import", "privacy", "system"] }).notNull(),
    /** Small structured payload: ids and short labels only, never private message bodies. */
    payload: jsonb("payload").notNull().default({}),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)],
);

/** Creator-authorized import of the creator's OWN content from another platform (CLAUDE.md §5). */
export const creatorImports = pgTable(
  "creator_imports",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    platform: text("platform", { enum: ["xiaohongshu", "instagram", "wechat", "other"] }).notNull(),
    originalUrl: text("original_url").notNull(),
    /** Creator affirmed they own the content and authorize Circle to republish it. */
    consentAt: timestamp("consent_at", { withTimezone: true }).notNull(),
    consentVersion: text("consent_version").notNull(),
    status: text("status", { enum: ["published", "withdrawn"] }).notNull().default("published"),
    postId: text("post_id").references(() => posts.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
  },
  (t) => [index("creator_imports_user_idx").on(t.userId)],
);

/** Privacy requests (access/export, deletion) — PIPEDA-style workflow, legal review pending. */
export const dataRequests = pgTable("data_requests", {
  id: id(),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  kind: text("kind", { enum: ["export", "delete"] }).notNull(),
  status: text("status", { enum: ["open", "completed", "rejected"] }).notNull().default("open"),
  createdAt: createdAt(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

/** Model usage ledger for cost caps (ADR-0006). */
export const modelUsage = pgTable(
  "model_usage",
  {
    id: id(),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    adapter: text("adapter").notNull(),
    model: text("model").notNull(),
    purpose: text("purpose").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    costMicros: integer("cost_micros").notNull().default(0),
    status: text("status", { enum: ["ok", "error", "timeout", "budget_exceeded", "fallback"] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("model_usage_created_idx").on(t.createdAt)],
);

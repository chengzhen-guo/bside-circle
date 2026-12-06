/**
 * Creator-authorized import (CLAUDE.md §5, ADR-0011).
 *
 * A logged-in creator pastes a link to THEIR OWN note on another platform and pastes
 * the text themselves. Circle never fetches, scrapes or crawls that URL: it is only
 * validated (https, public host) and used as an outbound "original" link.
 * AI assist is deterministic (parseIntent + model adapter) and only produces an
 * editable suggestion; nothing is published until the creator confirms with consent.
 */
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/src/db/types";
import { CHANNELS, creatorImports, posts, type Channel } from "@/src/db/schema";
import { INTERESTS, parseIntent } from "@/src/ai/intent";
import { completeWithFallback, getModelAdapter, MockModelAdapter } from "@/src/ai/model";
import { requireActive, type Viewer } from "@/src/domain/actor";
import { notify } from "@/src/domain/notifications";
import { createPost, splitTags } from "@/src/domain/posts";
import { AppError } from "@/src/lib/errors";
import { assertWithinLimits } from "@/src/safety/abuse";
import { audit } from "@/src/safety/audit";
import { cleanText, safeExternalUrl } from "./sanitize";

/** Bump when the consent wording changes; stored on every import row. */
export const IMPORT_CONSENT_VERSION = "creator-import-consent-v1";

export type ImportPlatform = "xiaohongshu" | "instagram" | "wechat" | "other";

const PLATFORM_HOSTS: [ImportPlatform, RegExp][] = [
  ["xiaohongshu", /(^|\.)(xiaohongshu\.com|xhslink\.com)$/i],
  ["instagram", /(^|\.)instagram\.com$/i],
  ["wechat", /^mp\.weixin\.qq\.com$/i],
];

export function detectPlatform(url: string): ImportPlatform {
  const host = new URL(url).hostname;
  return PLATFORM_HOSTS.find(([, re]) => re.test(host))?.[0] ?? "other";
}

/** Validate only — never fetched. Throws `invalid:url` for http, private hosts, javascript:, etc. */
export function validateImportUrl(raw: unknown): { url: string; platform: ImportPlatform } {
  const url = safeExternalUrl(typeof raw === "string" ? raw.trim() : raw);
  if (!url) throw new AppError("invalid", "url");
  return { url, platform: detectPlatform(url) };
}

/* ───────────────────────── AI-assisted suggestion (no publish) ───────────────────────── */

export interface ImportSuggestion {
  url: string;
  platform: ImportPlatform;
  title: string;
  body: string;
  channel: Channel;
  tags: string[];
  city: string | null;
  summary: string;
}

const suggestSchema = z.object({
  url: z.string(),
  title: z.string().trim().max(120).optional().default(""),
  text: z.string().trim().min(2).max(8000),
  locale: z.enum(["zh-CN", "en-CA"]).default("zh-CN"),
});

export async function suggestImport(
  input: z.input<typeof suggestSchema>,
  now = new Date(),
): Promise<ImportSuggestion> {
  const data = suggestSchema.parse(input);
  const { url, platform } = validateImportUrl(data.url);
  const intent = parseIntent(`${data.title}\n${data.text}`, now, data.locale);

  let channel: Channel = intent.channel ?? (intent.wantsCompanions ? "companions" : "lifestyle");
  if (/(作品|portfolio|showcase)/i.test(data.text) && !intent.channel) channel = "showcase";

  // Creator text is untrusted input: never placed in the system prompt (ADR-0006).
  // The suggestion is only an editable preview; it is never published by the model.
  const res = await completeWithFallback(getModelAdapter(), new MockModelAdapter(), {
    system: "Summarize the creator's own post in one short sentence. Output plain text only.",
    user: data.text,
    data: data.text,
    maxOutputTokens: 120,
    timeoutMs: 3000,
  });
  const summary = cleanText(res.text, 120);
  const firstLine = cleanText(data.text.split(/\n/)[0], 60);
  const title = cleanText(data.title, 120) || (firstLine.length >= 2 ? firstLine : summary.slice(0, 60));

  const tags = intent.interests
    .map((k) => (data.locale === "zh-CN" ? INTERESTS[k].zh : INTERESTS[k].en).toLowerCase())
    .slice(0, 6);
  return {
    url,
    platform,
    title,
    body: data.text,
    channel,
    tags,
    city: intent.area?.id ?? null,
    summary,
  };
}

/* ───────────────────────── Publish (explicit confirm + consent) ───────────────────────── */

const publishSchema = z.object({
  url: z.string(),
  consent: z.literal(true, { error: "consent_required" }),
  consentVersion: z.literal(IMPORT_CONSENT_VERSION),
  channel: z.enum(CHANNELS),
  title: z.string(),
  body: z.string(),
  city: z.string().nullable().optional(),
  tags: z.union([z.array(z.string()), z.string()]).optional(),
  visibility: z.enum(["public", "members", "private"]).default("public"),
  locale: z.enum(["zh-CN", "en-CA"]).default("zh-CN"),
});
export type PublishImportInput = z.input<typeof publishSchema>;

export async function publishImport(db: Db, viewer: Viewer, input: PublishImportInput) {
  const actor = requireActive(viewer);
  if (input.consent !== true) throw new AppError("invalid", "consent_required");
  if (input.consentVersion !== IMPORT_CONSENT_VERSION) throw new AppError("invalid", "consent_version");
  const { url, platform } = validateImportUrl(input.url);
  const data = publishSchema.parse(input);
  assertWithinLimits(actor.id, "import");

  const tags = Array.isArray(data.tags) ? data.tags : splitTags(data.tags);
  const { post, policy } = await createPost(db, actor, {
    channel: data.channel,
    title: data.title,
    body: data.body,
    city: data.city ?? null,
    tags,
    visibility: data.visibility,
    locale: data.locale,
    origin: "creator_import",
  });
  await db.update(posts).set({ originalUrl: url }).where(eq(posts.id, post.id));
  const [row] = await db
    .insert(creatorImports)
    .values({
      userId: actor.id,
      platform,
      originalUrl: url,
      consentAt: new Date(),
      consentVersion: data.consentVersion,
      postId: post.id,
    })
    .returning();
  await audit(db, {
    actorId: actor.id,
    action: "import.publish",
    targetType: "post",
    targetId: post.id,
    metadata: { importId: row.id, platform, consentVersion: data.consentVersion },
  });
  await notify(db, actor.id, "import", { importId: row.id, postId: post.id, status: post.status });
  return { post: { ...post, originalUrl: url }, policy, import: row };
}

/* ───────────────────────── My imports / withdrawal ───────────────────────── */

export async function listMyImports(db: Db, viewer: Viewer) {
  const actor = requireActive(viewer);
  return db
    .select({
      id: creatorImports.id,
      platform: creatorImports.platform,
      originalUrl: creatorImports.originalUrl,
      status: creatorImports.status,
      consentAt: creatorImports.consentAt,
      withdrawnAt: creatorImports.withdrawnAt,
      postId: creatorImports.postId,
      postTitle: posts.title,
      postStatus: posts.status,
    })
    .from(creatorImports)
    .leftJoin(posts, eq(posts.id, creatorImports.postId))
    .where(eq(creatorImports.userId, actor.id))
    .orderBy(desc(creatorImports.createdAt))
    .limit(100);
}

/**
 * Creator withdraws authorization: the post is soft-deleted and its embedding dropped so
 * it can no longer surface in Feed, search or AI retrieval (acceptance #4).
 */
export async function withdrawImport(db: Db, viewer: Viewer, importId: string) {
  const actor = requireActive(viewer);
  const [row] = await db
    .select()
    .from(creatorImports)
    .where(and(eq(creatorImports.id, importId), eq(creatorImports.userId, actor.id)))
    .limit(1);
  if (!row) throw new AppError("not_found");
  if (row.status === "withdrawn") return row;
  if (row.postId) {
    await db.update(posts).set({ status: "deleted", embedding: null }).where(eq(posts.id, row.postId));
  }
  const [updated] = await db
    .update(creatorImports)
    .set({ status: "withdrawn", withdrawnAt: new Date() })
    .where(eq(creatorImports.id, row.id))
    .returning();
  await audit(db, {
    actorId: actor.id,
    action: "import.withdraw",
    targetType: "post",
    targetId: row.postId ?? undefined,
    metadata: { importId: row.id, platform: row.platform },
  });
  return updated;
}

/** Provenance for the post page: original link of a still-authorized import. */
export async function importProvenance(db: Db, postId: string) {
  const [row] = await db
    .select({ originalUrl: creatorImports.originalUrl, platform: creatorImports.platform })
    .from(creatorImports)
    .where(and(eq(creatorImports.postId, postId), eq(creatorImports.status, "published")))
    .limit(1);
  if (!row) return null;
  const url = safeExternalUrl(row.originalUrl);
  return url ? { originalUrl: url, platform: row.platform } : null;
}

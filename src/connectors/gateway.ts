import { eq, inArray, lt, or } from "drizzle-orm";
import type { Db } from "@/src/db/types";
import { externalResults, sourcePolicies } from "@/src/db/schema";
import { flags } from "@/src/lib/flags";
import { checkContent } from "@/src/safety/policy";
import { cleanSummary, cleanTitle, looksLikeInjection, safeExternalUrl } from "./sanitize";
import type { DiscoveryQuery, ExternalResult, SourceConnector, SourcePolicy, SourceUse } from "./types";

export interface GatewayRefusal {
  source: string;
  reason:
    | "feature_disabled"
    | "no_policy"
    | "not_approved"
    | "search_not_allowed"
    | "display_not_allowed"
    | "timeout"
    | "error";
}
export interface GatewayDrop {
  source: string;
  externalId: string;
  reason: "invalid_url" | "expired" | "policy_signal" | "injection" | "empty";
}
export interface GatewayResponse {
  results: (ExternalResult & { reliability: number })[];
  refused: GatewayRefusal[];
  dropped: GatewayDrop[];
}

export interface GatewayOptions {
  timeoutMs?: number;
  maxPerSource?: number;
  now?: () => Date;
  /** Override flag for tests. */
  enabled?: boolean;
}

function toPolicy(row: typeof sourcePolicies.$inferSelect): SourcePolicy {
  return {
    id: row.id,
    source: row.source,
    approvalStatus: row.approvalStatus,
    allowedUses: row.allowedUses as SourceUse[],
    retentionSeconds: row.retentionSeconds,
    termsReviewedAt: row.termsReviewedAt?.toISOString() ?? null,
    attributionRequired: row.attributionRequired,
    reliability: row.reliability / 100,
  };
}

/**
 * The ONLY way application code may reach an external source (ADR-0005).
 * Enforces: global flag → policy approval → allowed uses → timeout/limits →
 * sanitization → content policy → field trimming → optional cache.
 */
export class ConnectorGateway {
  constructor(
    private db: Db,
    private connectors: SourceConnector[],
    private opts: GatewayOptions = {},
  ) {}

  async search(query: DiscoveryQuery): Promise<GatewayResponse> {
    const out: GatewayResponse = { results: [], refused: [], dropped: [] };
    const enabled = this.opts.enabled ?? flags.externalConnectors;
    if (!enabled) {
      out.refused = this.connectors.map((c) => ({ source: c.id, reason: "feature_disabled" as const }));
      return out;
    }
    const ids = this.connectors.map((c) => c.id);
    const policies = new Map(
      (await this.db.select().from(sourcePolicies).where(inArray(sourcePolicies.source, ids))).map((r) => [
        r.source,
        toPolicy(r),
      ]),
    );

    const runs = this.connectors.map(async (c) => {
      const policy = policies.get(c.id);
      if (!policy) return out.refused.push({ source: c.id, reason: "no_policy" });
      if (policy.approvalStatus !== "approved") return out.refused.push({ source: c.id, reason: "not_approved" });
      if (!policy.allowedUses.includes("search")) return out.refused.push({ source: c.id, reason: "search_not_allowed" });
      if (!policy.allowedUses.includes("display")) return out.refused.push({ source: c.id, reason: "display_not_allowed" });

      const ctrl = new AbortController();
      const timeoutMs = this.opts.timeoutMs ?? 4000;
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const raw = await Promise.race([
          c.search({ ...query, limit: Math.min(query.limit, this.opts.maxPerSource ?? 10) }, ctrl.signal),
          new Promise<never>((_, rej) => {
            timer = setTimeout(() => {
              ctrl.abort();
              rej(new Error("timeout"));
            }, timeoutMs);
          }),
        ]);
        for (const r of raw.slice(0, this.opts.maxPerSource ?? 10)) {
          const normalized = this.normalize(r, policy, out.dropped);
          if (normalized) out.results.push({ ...normalized, reliability: policy.reliability });
        }
      } catch (err) {
        out.refused.push({ source: c.id, reason: (err as Error).message === "timeout" ? "timeout" : "error" });
      } finally {
        if (timer) clearTimeout(timer);
      }
    });
    await Promise.all(runs);

    await this.cache(out.results, policies);
    return out;
  }

  private normalize(
    r: Omit<ExternalResult, "policyId" | "untrusted">,
    policy: SourcePolicy,
    dropped: GatewayDrop[],
  ): ExternalResult | null {
    const now = (this.opts.now ?? (() => new Date()))();
    const drop = (reason: GatewayDrop["reason"]) => {
      dropped.push({ source: policy.source, externalId: String(r.externalId), reason });
      return null;
    };
    const url = safeExternalUrl(r.originalUrl);
    if (!url) return drop("invalid_url");
    if (r.expiresAt && new Date(r.expiresAt) < now) return drop("expired");
    const title = cleanTitle(r.title);
    const summary = cleanSummary(r.summary);
    if (!title) return drop("empty");
    if (looksLikeInjection(`${title} ${summary}`)) return drop("injection");
    // Illegal / commercial-solicitation content must never be recommended (acceptance #7).
    if (checkContent(title, summary).decision !== "allow") return drop("policy_signal");

    return {
      source: policy.source,
      externalId: String(r.externalId).slice(0, 128),
      originalUrl: url,
      title,
      summary: policy.allowedUses.includes("summarize") ? summary : undefined,
      category: cleanTitle(r.category) || undefined,
      city: cleanTitle(r.city) || undefined,
      startsAt: r.startsAt,
      publishedAt: r.publishedAt,
      lastVerifiedAt: r.lastVerifiedAt,
      expiresAt: r.expiresAt,
      isSynthetic: r.isSynthetic,
      policyId: policy.id,
      untrusted: true,
    };
  }

  private async cache(results: ExternalResult[], policies: Map<string, SourcePolicy>) {
    const now = (this.opts.now ?? (() => new Date()))();
    for (const r of results) {
      const p = policies.get(r.source);
      if (!p || !p.allowedUses.includes("cache") || !p.retentionSeconds) continue;
      const policyExpiry = new Date(now.getTime() + p.retentionSeconds * 1000);
      const expiresAt = r.expiresAt && new Date(r.expiresAt) < policyExpiry ? new Date(r.expiresAt) : policyExpiry;
      await this.db
        .insert(externalResults)
        .values({
          source: r.source,
          externalId: r.externalId,
          policyId: p.id,
          payload: r,
          lastVerifiedAt: new Date(r.lastVerifiedAt),
          expiresAt,
        })
        .onConflictDoUpdate({
          target: [externalResults.source, externalResults.externalId],
          set: { payload: r, lastVerifiedAt: new Date(r.lastVerifiedAt), expiresAt },
        });
    }
  }
}

/** Revoke a source and purge everything cached from it. */
export async function revokeSource(db: Db, source: string) {
  await db.update(sourcePolicies).set({ approvalStatus: "revoked" }).where(eq(sourcePolicies.source, source));
  await db.delete(externalResults).where(eq(externalResults.source, source));
}

/** Purge expired cache rows and rows whose policy is no longer approved (jobs/purge-external.ts). */
export async function purgeExternalCache(db: Db, now = new Date()) {
  await db.delete(externalResults).where(lt(externalResults.expiresAt, now));
  const revoked = await db
    .select({ source: sourcePolicies.source })
    .from(sourcePolicies)
    .where(or(eq(sourcePolicies.approvalStatus, "revoked"), eq(sourcePolicies.approvalStatus, "pending")));
  if (revoked.length) {
    await db.delete(externalResults).where(inArray(externalResults.source, revoked.map((r) => r.source)));
  }
}

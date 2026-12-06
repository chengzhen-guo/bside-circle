/** Connector SDK contract (CLAUDE.md §5). */
export type SourceUse = "search" | "display" | "summarize" | "cache" | "embed";

export interface SourcePolicy {
  id: string;
  source: string;
  approvalStatus: "pending" | "approved" | "revoked";
  allowedUses: SourceUse[];
  retentionSeconds?: number | null;
  termsReviewedAt?: string | null;
  attributionRequired: boolean;
  /** 0..1 */
  reliability: number;
}

export interface DiscoveryQuery {
  text: string;
  locale: "zh-CN" | "en-CA";
  city?: string;
  dateFrom?: string;
  dateTo?: string;
  keywords?: string[];
  limit: number;
}

export interface ExternalResult {
  source: string;
  externalId: string;
  originalUrl: string;
  title: string;
  summary?: string;
  category?: string;
  city?: string;
  startsAt?: string;
  publishedAt?: string;
  lastVerifiedAt: string;
  expiresAt?: string;
  policyId: string;
  /** Set by the gateway: content came from outside and must be treated as data only. */
  untrusted: true;
  isSynthetic?: boolean;
}

/** What a provider returns before the gateway stamps policy/trust fields. */
export type RawExternalResult = Omit<ExternalResult, "policyId" | "untrusted">;

export interface SourceConnector {
  id: string;
  displayName: string;
  search(query: DiscoveryQuery, signal: AbortSignal): Promise<RawExternalResult[]>;
}

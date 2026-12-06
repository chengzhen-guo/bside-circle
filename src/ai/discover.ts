import type { Db } from "@/src/db/types";
import { searchEvents } from "@/src/db/schema";
import type { Viewer } from "@/src/domain/actor";
import { ConnectorGateway, type GatewayRefusal } from "@/src/connectors/gateway";
import { defaultConnectors } from "@/src/connectors/registry";
import type { ExternalResult } from "@/src/connectors/types";
import { score } from "@/src/search/rank";
import { searchPosts } from "@/src/search/native";
import { keywordScore, tokenize } from "@/src/search/tokenize";
import { areaById } from "@/src/lib/geo";
import { INTERESTS, parseIntent, type Intent } from "./intent";
import { enhanceIntent } from "./enhance";
import { getModelAdapter, isRealAdapter, type ModelAdapter } from "./model";

export interface NativeCard {
  kind: "native";
  id: string;
  title: string;
  snippet: string;
  channel: string;
  city: string | null;
  eventStartsAt: string | null;
  authorHandle: string;
  authorName: string;
  createdAt: string;
  isSynthetic: boolean;
  url: string;
  score: number;
}

export interface ExternalCard {
  kind: "external";
  source: string;
  externalId: string;
  title: string;
  summary: string | null;
  city: string | null;
  startsAt: string | null;
  lastVerifiedAt: string;
  originalUrl: string;
  isSynthetic: boolean;
  score: number;
}

export interface IntentSummary {
  area: { id: string; zh: string; en: string } | null;
  time: { label: string; from: string; to: string } | null;
  interests: { id: string; zh: string; en: string }[];
  channel: string | null;
  wantsCompanions: boolean;
}

export interface DiscoveryResponse {
  intent: IntentSummary;
  native: NativeCard[];
  external: ExternalCard[];
  refused: GatewayRefusal[];
  zeroResult: boolean;
  suggestDraft: boolean;
}

export interface DiscoverDeps {
  gateway?: ConnectorGateway;
  now?: Date;
  /** Persist anonymous metrics (search_events). Default true. */
  log?: boolean;
  /** Override the model adapter (tests). Default: getModelAdapter() — mock unless FEATURE_REAL_MODEL + key. */
  modelAdapter?: ModelAdapter;
}

function snippet(body: string, max = 140) {
  const s = body.replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

export function summarizeIntent(i: Intent): IntentSummary {
  return {
    area: i.area ? { id: i.area.id, zh: i.area.zh, en: i.area.en } : null,
    time: i.time ? { label: i.time.label, from: i.time.from.toISOString(), to: i.time.to.toISOString() } : null,
    interests: i.interests.map((id) => ({ id, zh: INTERESTS[id].zh, en: INTERESTS[id].en })),
    channel: i.channel ?? null,
    wantsCompanions: i.wantsCompanions,
  };
}

/**
 * Circle AI discovery pipeline (ADR-0006).
 * Results only ever come from retrieval — the response builder never invents items.
 */
export async function discover(
  db: Db,
  viewer: Viewer,
  input: { text: string; locale: "zh-CN" | "en-CA" },
  deps: DiscoverDeps = {},
): Promise<DiscoveryResponse> {
  const started = Date.now();
  const now = deps.now ?? new Date();
  let intent = parseIntent(input.text, now, input.locale);
  const adapter = deps.modelAdapter ?? getModelAdapter();
  if (isRealAdapter(adapter)) {
    // Enhancement only: the model may fill gaps from closed vocabularies; results still come from retrieval.
    intent = await enhanceIntent(input.text, intent, { db, adapter, userId: viewer?.id ?? null, now });
  }

  const nativeP = searchPosts(db, viewer, {
    text: intent.raw,
    expansions: intent.expansions,
    city: intent.area?.id,
    channel: intent.channel,
    dateFrom: intent.time?.from,
    dateTo: intent.time?.to,
    limit: 8,
    now,
  });

  const gateway = deps.gateway ?? new ConnectorGateway(db, defaultConnectors());
  const extP = gateway.search({
    text: intent.raw,
    locale: input.locale,
    city: intent.area?.id,
    dateFrom: intent.time?.from.toISOString(),
    dateTo: intent.time?.to.toISOString(),
    keywords: intent.expansions,
    limit: 8,
  });

  const [nativeHits, ext] = await Promise.all([nativeP, extP]);

  const native: NativeCard[] = nativeHits.map((h) => ({
    kind: "native",
    id: h.id,
    title: h.title,
    snippet: snippet(h.body),
    channel: h.channel,
    city: h.city,
    eventStartsAt: h.eventStartsAt?.toISOString() ?? null,
    authorHandle: h.authorHandle,
    authorName: h.authorName,
    createdAt: h.createdAt.toISOString(),
    isSynthetic: h.isSynthetic,
    url: `/p/${h.id}`,
    score: h.score,
  }));

  const qTokens = tokenize([intent.raw, ...intent.expansions].join(" "));
  const external: ExternalCard[] = dedupe(ext.results)
    .map((r) => ({
      kind: "external" as const,
      source: r.source,
      externalId: r.externalId,
      title: r.title,
      summary: r.summary ?? null,
      city: areaById(r.city)?.id ?? r.city ?? null,
      startsAt: r.startsAt ?? null,
      lastVerifiedAt: r.lastVerifiedAt,
      originalUrl: r.originalUrl,
      isSynthetic: !!r.isSynthetic,
      score: score({
        keyword: keywordScore(qTokens, `${r.title} ${r.summary ?? ""} ${r.category ?? ""}`),
        vector: 0,
        wantedArea: intent.area?.id,
        area: r.city,
        dateFrom: intent.time?.from,
        dateTo: intent.time?.to,
        eventStartsAt: r.startsAt ? new Date(r.startsAt) : null,
        publishedAt: r.publishedAt ? new Date(r.publishedAt) : null,
        reliability: r.reliability,
        now,
      }),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);

  const zeroResult = native.length === 0 && external.length === 0;
  const refused = ext.refused;

  if (deps.log !== false) {
    await db.insert(searchEvents).values({
      userId: viewer?.id ?? null,
      surface: "ai",
      intent: { ...summarizeIntent(intent) }, // structured only; raw text is not stored
      nativeCount: native.length,
      externalCount: external.length,
      zeroResult,
      refusedSources: refused.map((r) => `${r.source}:${r.reason}`),
      latencyMs: Date.now() - started,
    });
  }

  return {
    intent: summarizeIntent(intent),
    native,
    external,
    refused,
    zeroResult,
    suggestDraft: zeroResult || (intent.wantsCompanions && native.length < 3),
  };
}

function dedupe<T extends ExternalResult>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((r) => {
    const key = `${r.title.toLowerCase()}|${r.startsAt ?? ""}`;
    const k2 = `${r.source}|${r.externalId}`;
    if (seen.has(key) || seen.has(k2)) return false;
    seen.add(key);
    seen.add(k2);
    return true;
  });
}

import { and, desc, eq, gte, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/src/db/types";
import { CHANNELS, posts, profiles } from "@/src/db/schema";
import { listableFilter, postCardFields, type PostCard } from "@/src/domain/posts";
import type { Viewer } from "@/src/domain/actor";
import { areaById } from "@/src/lib/geo";
import { getEmbedder } from "./embedding";
import { score } from "./rank";
import { keywordScore, tokenize } from "./tokenize";

export interface NativeSearchQuery {
  text: string;
  channel?: (typeof CHANNELS)[number];
  city?: string | null;
  dateFrom?: Date;
  dateTo?: Date;
  /** Extra terms (e.g. interest synonyms from the intent parser). */
  expansions?: string[];
  limit?: number;
  now?: Date;
}

export interface NativeHit extends PostCard {
  score: number;
  keyword: number;
  vector: number;
}

const CANDIDATE_LIMIT = 400;
const MIN_SCORE = 0.08;

/**
 * Hybrid native search shared by Classic search and Circle AI (ADR-0004).
 * All visibility / status / synthetic filtering goes through `listableFilter`.
 */
export async function searchPosts(db: Db, viewer: Viewer, q: NativeSearchQuery): Promise<NativeHit[]> {
  const queryText = [q.text, ...(q.expansions ?? [])].join(" ");
  const qTokens = tokenize(queryText);
  const conds: SQL[] = [listableFilter(viewer)];
  if (q.channel) conds.push(eq(posts.channel, q.channel));
  if (q.dateFrom && q.dateTo) {
    // Keep undated posts as weaker candidates; drop events clearly outside a widened window.
    const from = new Date(q.dateFrom.getTime() - 3 * 86_400_000);
    const to = new Date(q.dateTo.getTime() + 3 * 86_400_000);
    conds.push(or(isNull(posts.eventStartsAt), and(gte(posts.eventStartsAt, from), lte(posts.eventStartsAt, to)))!);
  }

  const qVec = await getEmbedder().embed(queryText);
  const vecLiteral = `[${qVec.join(",")}]`;
  const vsim = sql<number>`coalesce(1 - (${posts.embedding} <=> ${vecLiteral}::vector), 0)`;

  const rows = await db
    .select({ ...postCardFields, vsim })
    .from(posts)
    .innerJoin(profiles, eq(profiles.userId, posts.authorId))
    .where(and(...conds))
    .orderBy(desc(posts.createdAt))
    .limit(CANDIDATE_LIMIT);

  const wantedArea = q.city ? (areaById(q.city)?.id ?? q.city) : null;
  const hits: NativeHit[] = rows.map(({ vsim: v, ...r }) => {
    const kw = keywordScore(qTokens, `${r.title}\n${r.body}\n${r.tags.join(" ")}\n${r.city ?? ""}`);
    const vector = Number(v) || 0;
    return {
      ...r,
      keyword: kw,
      vector,
      score: score({
        keyword: kw,
        vector,
        wantedArea,
        area: r.city,
        dateFrom: q.dateFrom,
        dateTo: q.dateTo,
        eventStartsAt: r.eventStartsAt,
        publishedAt: r.createdAt,
        reliability: 0.8,
        now: q.now,
      }),
    };
  });

  return hits
    .filter((h) => qTokens.length === 0 || h.keyword > 0 || h.vector > 0.25)
    .filter((h) => h.score >= MIN_SCORE || qTokens.length === 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.min(q.limit ?? 20, 50));
}

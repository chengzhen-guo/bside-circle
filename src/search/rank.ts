import { areaAffinity } from "@/src/lib/geo";

export interface RankInput {
  keyword: number; // 0..1
  vector: number; // -1..1
  wantedArea?: string | null;
  area?: string | null;
  dateFrom?: Date;
  dateTo?: Date;
  eventStartsAt?: Date | null;
  publishedAt?: Date | null;
  reliability?: number; // 0..1, native = 0.8
  now?: Date;
}

/** Explainable score; see ADR-0004. Returns 0..~1. */
export function score(i: RankInput): number {
  const relevance = 0.6 * i.keyword + 0.4 * Math.max(0, i.vector);
  const geo = areaAffinity(i.wantedArea, i.area);
  let time = 1;
  if (i.dateFrom || i.dateTo) {
    if (i.eventStartsAt) {
      const t = i.eventStartsAt.getTime();
      const inWindow = (!i.dateFrom || t >= i.dateFrom.getTime()) && (!i.dateTo || t <= i.dateTo.getTime());
      time = inWindow ? 1 : 0.3;
    } else {
      time = 0.6; // undated posts are weaker matches for a date-bound query
    }
  }
  const now = (i.now ?? new Date()).getTime();
  const ageDays = i.publishedAt ? (now - i.publishedAt.getTime()) / 86_400_000 : 30;
  const freshness = 0.7 + 0.3 * Math.exp(-Math.max(0, ageDays) / 30);
  const reliability = i.reliability ?? 0.8;
  return relevance * (0.5 + 0.5 * geo) * time * freshness * (0.6 + 0.4 * reliability);
}

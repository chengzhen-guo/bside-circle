import { and, count, gte, sql } from "drizzle-orm";
import type { Db } from "@/src/db/types";
import { moderationCases, posts, reports, searchEvents, users } from "@/src/db/schema";
import { requireModerator, type Viewer } from "@/src/domain/actor";

export interface OpsMetrics {
  windowDays: number;
  searches: { surface: string; total: number; zeroResult: number; zeroRate: number; avgLatencyMs: number; p95LatencyMs: number; externalShare: number }[];
  refusedSources: { source: string; count: number }[];
  content: { nativePosts: number; newPosts: number; syntheticPosts: number; aiDraftPosts: number; creatorImports: number };
  users: { total: number; newUsers: number };
  safety: { openCases: number; urgentOpen: number; reports: number; medianHoursToResolve: number | null };
}

/**
 * Growth / health metrics from CLAUDE.md §10 (zero-result rate, native conversion,
 * external dependency, report handling time). Aggregates only — no raw queries or PII.
 */
export async function getOpsMetrics(db: Db, viewer: Viewer, windowDays = 7, now = new Date()): Promise<OpsMetrics> {
  requireModerator(viewer);
  const since = new Date(now.getTime() - windowDays * 86_400_000);

  const searchRows = await db
    .select({
      surface: searchEvents.surface,
      total: count(),
      zero: sql<number>`count(*) filter (where ${searchEvents.zeroResult})::int`,
      avgLatency: sql<number>`coalesce(avg(${searchEvents.latencyMs}), 0)::int`,
      p95: sql<number>`coalesce(percentile_cont(0.95) within group (order by ${searchEvents.latencyMs}), 0)::int`,
      withExternal: sql<number>`count(*) filter (where ${searchEvents.externalCount} > 0)::int`,
    })
    .from(searchEvents)
    .where(gte(searchEvents.createdAt, since))
    .groupBy(searchEvents.surface);

  const refused = await db
    .select({ source: sql<string>`split_part(r, ':', 1)`, count: sql<number>`count(*)::int` })
    .from(sql`${searchEvents}, unnest(${searchEvents.refusedSources}) as r`)
    .where(and(gte(searchEvents.createdAt, since), sql`split_part(r, ':', 2) <> 'feature_disabled'`))
    .groupBy(sql`1`)
    .orderBy(sql`2 desc`);

  const [c] = await db
    .select({
      nativePosts: sql<number>`count(*) filter (where ${posts.status} = 'active' and not ${posts.isSynthetic})::int`,
      newPosts: sql<number>`count(*) filter (where ${posts.createdAt} >= ${since} and not ${posts.isSynthetic})::int`,
      syntheticPosts: sql<number>`count(*) filter (where ${posts.isSynthetic})::int`,
      aiDraftPosts: sql<number>`count(*) filter (where ${posts.origin} = 'ai_draft')::int`,
      creatorImports: sql<number>`count(*) filter (where ${posts.origin} = 'creator_import')::int`,
    })
    .from(posts);

  const [u] = await db
    .select({
      total: sql<number>`count(*) filter (where ${users.status} <> 'deleted' and not ${users.isSynthetic})::int`,
      newUsers: sql<number>`count(*) filter (where ${users.createdAt} >= ${since} and not ${users.isSynthetic})::int`,
    })
    .from(users);

  const [s] = await db
    .select({
      openCases: sql<number>`count(*) filter (where ${moderationCases.status} = 'open')::int`,
      urgentOpen: sql<number>`count(*) filter (where ${moderationCases.status} = 'open' and ${moderationCases.priority} = 'urgent')::int`,
      median: sql<number | null>`percentile_cont(0.5) within group (order by extract(epoch from (${moderationCases.resolvedAt} - ${moderationCases.createdAt})) / 3600) filter (where ${moderationCases.resolvedAt} is not null and ${moderationCases.createdAt} >= ${since})`,
    })
    .from(moderationCases);
  const [r] = await db.select({ n: count() }).from(reports).where(gte(reports.createdAt, since));

  return {
    windowDays,
    searches: searchRows.map((x) => ({
      surface: x.surface,
      total: x.total,
      zeroResult: x.zero,
      zeroRate: x.total ? x.zero / x.total : 0,
      avgLatencyMs: x.avgLatency,
      p95LatencyMs: x.p95,
      externalShare: x.total ? x.withExternal / x.total : 0,
    })),
    refusedSources: refused,
    content: c,
    users: u,
    safety: {
      openCases: s.openCases,
      urgentOpen: s.urgentOpen,
      reports: r.n,
      medianHoursToResolve: s.median === null ? null : Math.round(Number(s.median) * 10) / 10,
    },
  };
}


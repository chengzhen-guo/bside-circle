import { MOCK_EVENTS } from "../fixtures/mock-events";
import type { DiscoveryQuery, RawExternalResult, SourceConnector } from "../types";
import { keywordScore, tokenize } from "@/src/search/tokenize";
import { torontoDayStart, torontoWeekday } from "@/src/lib/time";

/** Mock provider backed by synthetic fixtures. Never makes network calls. */
export class MockEventsConnector implements SourceConnector {
  id = "mock-events";
  displayName = "Mock Events (synthetic)";

  constructor(private now: () => Date = () => new Date()) {}

  async search(q: DiscoveryQuery): Promise<RawExternalResult[]> {
    const tokens = tokenize([q.text, ...(q.keywords ?? [])].join(" "));
    const base = this.now();
    const from = q.dateFrom ? new Date(q.dateFrom) : undefined;
    const to = q.dateTo ? new Date(q.dateTo) : undefined;
    const toSaturday = (6 - torontoWeekday(base) + 7) % 7;
    return MOCK_EVENTS.map((e) => {
      const day = torontoDayStart(base, toSaturday + e.dayOffset);
      const startsAt = new Date(day.getTime() + e.hour * 3600_000);
      return { e, startsAt, kw: keywordScore(tokens, `${e.title} ${e.summary} ${e.tags.join(" ")}`) };
    })
      .filter(({ startsAt }) => startsAt.getTime() > base.getTime())
      .filter(({ kw }) => tokens.length === 0 || kw > 0)
      .filter(({ e }) => !q.city || e.city === q.city || q.city === "gta")
      .filter(({ startsAt }) => (!from || startsAt >= from) && (!to || startsAt <= to))
      .sort((a, b) => b.kw - a.kw)
      .slice(0, q.limit)
      .map(({ e, startsAt }) => ({
        source: this.id,
        externalId: e.id,
        originalUrl: `https://events.example/${e.id}`,
        title: e.title,
        summary: e.summary,
        category: e.category,
        city: e.city,
        startsAt: startsAt.toISOString(),
        publishedAt: new Date(base.getTime() - 2 * 86_400_000).toISOString(),
        lastVerifiedAt: base.toISOString(),
        expiresAt: new Date(startsAt.getTime() + 6 * 3600_000).toISOString(),
        isSynthetic: true,
      }));
  }
}

/** A connector that is registered but must never be reachable without approval. */
export class UnapprovedPlaceholderConnector implements SourceConnector {
  constructor(
    public id: string,
    public displayName: string,
  ) {}
  async search(): Promise<RawExternalResult[]> {
    throw new Error(`${this.id} has no implementation; it must not be called before authorization`);
  }
}

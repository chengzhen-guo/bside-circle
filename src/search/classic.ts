import type { Db } from "@/src/db/types";
import { searchEvents } from "@/src/db/schema";
import type { Viewer } from "@/src/domain/actor";
import { findArea } from "@/src/lib/geo";
import { searchPosts } from "./native";

/** Classic keyword search entry point: same native search as Circle AI, plus metrics. */
export async function classicSearch(db: Db, viewer: Viewer, raw: string) {
  const query = raw.trim().slice(0, 200);
  if (!query) return [];
  const started = Date.now();
  const results = await searchPosts(db, viewer, { text: query, city: findArea(query)?.id, limit: 30 });
  await db.insert(searchEvents).values({
    userId: viewer?.id ?? null,
    surface: "classic",
    nativeCount: results.length,
    zeroResult: results.length === 0,
    latencyMs: Date.now() - started,
  });
  return results;
}

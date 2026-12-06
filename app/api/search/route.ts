import { getDb } from "@/src/db/client";
import { searchPosts } from "@/src/search/native";
import { handle } from "@/src/lib/api";
import { findArea } from "@/src/lib/geo";
import { getViewer } from "@/src/lib/session";

/** Shared native search API (same visibility rules as Classic and AI UIs). */
export async function GET(req: Request) {
  return handle(async () => {
    const q = (new URL(req.url).searchParams.get("q") ?? "").slice(0, 200);
    const hits = await searchPosts(await getDb(), await getViewer(), { text: q, city: findArea(q)?.id, limit: 20 });
    return { results: hits.map(({ body, ...h }) => ({ ...h, snippet: body.slice(0, 160) })) };
  });
}

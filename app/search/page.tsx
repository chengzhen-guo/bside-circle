import Link from "next/link";
import { PostCard } from "@/components/post-card";
import { getDb } from "@/src/db/client";
import { classicSearch } from "@/src/search/classic";
import { getDict } from "@/src/lib/i18n/server";
import { getViewer } from "@/src/lib/session";

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const { locale, t } = await getDict();
  const viewer = await getViewer();
  const db = await getDb();
  const query = q.trim().slice(0, 200);
  const results = await classicSearch(db, viewer, query);
  return (
    <div className="space-y-4">
      <form className="flex gap-2" action="/search">
        <input name="q" defaultValue={query} placeholder={t.search.placeholder} className="input" autoFocus />
        <button className="btn btn-primary">{t.nav.search}</button>
      </form>
      {query && (
        <>
          <h1 className="text-sm font-semibold text-muted">{t.search.results} · {results.length}</h1>
          {results.length === 0 ? (
            <div className="card p-6 text-center text-sm text-muted">
              <p>{t.search.none}</p>
              <Link href={`/ai?q=${encodeURIComponent(query)}`} className="mt-2 inline-block text-ai underline">✦ {t.feed.tryAi}</Link>
            </div>
          ) : (
            <div className="grid gap-3">
              {results.map((p) => <PostCard key={p.id} post={p} t={t} locale={locale} />)}
            </div>
          )}
        </>
      )}
    </div>
  );
}

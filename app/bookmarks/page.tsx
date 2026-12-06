import { redirect } from "next/navigation";
import { PostCard } from "@/components/post-card";
import { getDb } from "@/src/db/client";
import { listBookmarks } from "@/src/domain/posts";
import { getDict } from "@/src/lib/i18n/server";
import { getViewer } from "@/src/lib/session";

export default async function BookmarksPage() {
  const viewer = await getViewer();
  if (!viewer) redirect("/account/login?next=/bookmarks");
  const { locale, t } = await getDict();
  const posts = await listBookmarks(await getDb(), viewer);
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-bold">{t.nav.bookmarks}</h1>
      {posts.length === 0 && <p className="text-sm text-muted">{t.feed.empty}</p>}
      {posts.map((p) => <PostCard key={p.id} post={p} t={t} locale={locale} />)}
    </div>
  );
}

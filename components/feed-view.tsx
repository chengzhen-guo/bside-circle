import Link from "next/link";
import { ChannelNav, PostCard } from "@/components/post-card";
import { getDb } from "@/src/db/client";
import { listFeed } from "@/src/domain/posts";
import { getDict } from "@/src/lib/i18n/server";
import { getViewer } from "@/src/lib/session";

export async function FeedView({ channel }: { channel?: string }) {
  const { locale, t } = await getDict();
  const viewer = await getViewer();
  const posts = await listFeed(await getDb(), viewer, { channel, limit: 30 });
  const ch = channel ? t.channels[channel as keyof typeof t.channels] : undefined;
  return (
    <div className="space-y-4">
      <section className="card flex flex-col gap-3 bg-ai-soft p-4 sm:flex-row sm:items-center">
        <div className="flex-1">
          <h1 className="text-lg font-semibold">{ch ? ch.name : t.tagline}</h1>
          <p className="text-sm text-muted">{ch ? ch.desc : t.ai.subtitle}</p>
        </div>
        <Link href="/ai" className="btn btn-ai">✦ {t.nav.ai}</Link>
      </section>
      <ChannelNav t={t} active={channel} />
      <h2 className="text-sm font-semibold text-muted">{t.feed.latest}</h2>
      {posts.length === 0 ? (
        <div className="card p-8 text-center text-sm text-muted">
          <p>{t.feed.empty}</p>
          <Link href="/ai" className="mt-2 inline-block text-ai underline">{t.feed.tryAi}</Link>
        </div>
      ) : (
        <div className="grid gap-3">
          {posts.map((p) => (
            <PostCard key={p.id} post={p} t={t} locale={locale} />
          ))}
        </div>
      )}
    </div>
  );
}

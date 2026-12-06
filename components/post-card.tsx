import Link from "next/link";
import type { Dict } from "@/src/lib/i18n";
import { areaById } from "@/src/lib/geo";
import { formatLocal } from "@/src/lib/time";
import type { PostCard as PostCardData } from "@/src/domain/posts";

export function areaName(id: string | null | undefined, locale: string) {
  const a = areaById(id);
  if (!a) return id ?? "";
  return locale === "zh-CN" ? a.zh : a.en;
}

export function SyntheticBadge({ t }: { t: Dict }) {
  return <span className="badge bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-200">{t.post.synthetic}</span>;
}

export function PostCard({ post, t, locale }: { post: PostCardData; t: Dict; locale: string }) {
  const ch = t.channels[post.channel as keyof Dict["channels"]];
  return (
    <article className="card p-4 transition hover:border-accent">
      <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted">
        <Link href={`/c/${post.channel}`} className="badge bg-accent-soft text-accent">{ch?.name ?? post.channel}</Link>
        {post.city && <span>📍 {areaName(post.city, locale)}</span>}
        {post.eventStartsAt && <span>🗓 {formatLocal(post.eventStartsAt, locale)}</span>}
        {post.isSynthetic && <SyntheticBadge t={t} />}
      </div>
      <Link href={`/p/${post.id}`} className="block">
        <h3 className="text-base font-semibold leading-snug hover:text-accent">{post.title}</h3>
        <p className="mt-1 line-clamp-2 text-sm text-muted">{post.body}</p>
      </Link>
      <div className="mt-2 flex items-center gap-3 text-xs text-muted">
        <Link href={`/u/${post.authorHandle}`} className="hover:text-accent">@{post.authorHandle}</Link>
        <span>♥ {post.likeCount}</span>
        <span>💬 {post.commentCount}</span>
        {post.tags.length > 0 && <span className="truncate">#{post.tags.join(" #")}</span>}
      </div>
    </article>
  );
}

export function ChannelNav({ t, active }: { t: Dict; active?: string }) {
  const entries = Object.entries(t.channels);
  const cls = (on: boolean) =>
    `whitespace-nowrap rounded-full border px-3 py-1 text-sm ${on ? "border-accent bg-accent text-white" : "border-border bg-card hover:border-accent"}`;
  return (
    <nav className="flex gap-2 overflow-x-auto pb-1">
      <Link href="/" className={cls(!active)}>{t.feed.all}</Link>
      {entries.map(([id, c]) => (
        <Link key={id} href={`/c/${id}`} className={cls(active === id)} title={c.desc}>
          {c.name}
        </Link>
      ))}
    </nav>
  );
}

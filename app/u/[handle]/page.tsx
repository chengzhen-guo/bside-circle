import Link from "next/link";
import { notFound } from "next/navigation";
import { toggleFollowAction } from "@/app/actions";
import { areaName, PostCard, SyntheticBadge } from "@/components/post-card";
import { getDb } from "@/src/db/client";
import { listFeed } from "@/src/domain/posts";
import { getProfileByHandle } from "@/src/domain/profiles";
import { AppError } from "@/src/lib/errors";
import { getDict } from "@/src/lib/i18n/server";
import { getViewer } from "@/src/lib/session";
import { LoadMore, parseBefore } from "@/components/load-more";
import { communityDict } from "@/src/lib/i18n/features/community";

const PAGE_SIZE = 30;

export default async function ProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ before?: string }>;
}) {
  const { handle } = await params;
  const cursor = parseBefore((await searchParams).before);
  const { locale, t } = await getDict();
  const viewer = await getViewer();
  const db = await getDb();
  let profile;
  try {
    profile = await getProfileByHandle(db, viewer, decodeURIComponent(handle));
  } catch (e) {
    if (e instanceof AppError) notFound();
    throw e;
  }
  const posts = await listFeed(db, viewer, { authorId: profile.userId, before: cursor, limit: PAGE_SIZE });
  const isSelf = viewer?.id === profile.userId;
  return (
    <div className="space-y-4">
      <section className="card flex flex-col gap-3 p-5 sm:flex-row sm:items-start">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-accent-soft text-xl font-bold text-accent">
          {profile.displayName.slice(0, 1)}
        </div>
        <div className="flex-1">
          <h1 className="flex items-center gap-2 text-xl font-bold">
            {profile.displayName} {profile.isSynthetic && <SyntheticBadge t={t} />}
          </h1>
          <p className="text-sm text-muted">
            @{profile.handle} {profile.city && `· 📍 ${areaName(profile.city, locale)}`} · {profile.followers} followers
          </p>
          {profile.bio && <p className="mt-2 text-sm">{profile.bio}</p>}
          {profile.interests.length > 0 && <p className="mt-1 text-xs text-muted">#{profile.interests.join(" #")}</p>}
        </div>
        {isSelf ? (
          <Link href="/account/settings" className="btn btn-ghost">{t.profile.edit}</Link>
        ) : viewer ? (
          <form action={toggleFollowAction}>
            <input type="hidden" name="userId" value={profile.userId} />
            <input type="hidden" name="handle" value={profile.handle} />
            <button className={`btn ${profile.following ? "btn-ghost" : "btn-primary"}`}>
              {profile.following ? t.profile.unfollow : t.profile.follow}
            </button>
          </form>
        ) : null}
      </section>
      <h2 className="text-sm font-semibold text-muted">{t.profile.posts}</h2>
      <div className="grid gap-3">
        {posts.map((p) => <PostCard key={p.id} post={p} t={t} locale={locale} />)}
      </div>
      <LoadMore
        basePath={`/u/${encodeURIComponent(profile.handle)}`}
        items={posts}
        pageSize={PAGE_SIZE}
        hasCursor={!!cursor}
        labels={communityDict(locale)}
      />
    </div>
  );
}

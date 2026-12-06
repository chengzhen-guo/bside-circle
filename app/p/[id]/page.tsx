import Link from "next/link";
import { notFound } from "next/navigation";
import { addCommentAction, deletePostAction, moderateAction, toggleBookmarkAction, toggleLikeAction } from "@/app/actions";
import { deleteCommentAction } from "@/app/(community)/actions";
import { communityDict } from "@/src/lib/i18n/features/community";
import { Flash } from "@/components/flash";
import { areaName, SyntheticBadge } from "@/components/post-card";
import { ReportForm } from "@/components/report-form";
import { getDb } from "@/src/db/client";
import { isModerator } from "@/src/domain/actor";
import { getPost, listComments } from "@/src/domain/posts";
import { importProvenance } from "@/src/connectors/creator-import";
import { importDict } from "@/src/lib/i18n/features/import";
import { AppError } from "@/src/lib/errors";
import { getDict } from "@/src/lib/i18n/server";
import { getViewer } from "@/src/lib/session";
import { formatLocal } from "@/src/lib/time";

export default async function PostPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; reported?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { locale, t } = await getDict();
  const viewer = await getViewer();
  const db = await getDb();
  let post;
  try {
    post = await getPost(db, viewer, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "not_found") notFound();
    throw e;
  }
  const comments = await listComments(db, viewer, id);
  const provenance = post.origin === "creator_import" ? await importProvenance(db, id) : null;
  const isOwner = viewer?.id === post.authorId;
  const ch = t.channels[post.channel as keyof typeof t.channels];
  const cd = communityDict(locale);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Flash error={sp.error ? t.common.error : null} ok={sp.reported ? t.report.thanks : null} />
      {post.status === "pending" && <Flash error={t.post.pendingNotice} />}
      {post.status === "limited" && <Flash error={t.post.limitedNotice} />}
      <article className="card space-y-3 p-5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <Link href={`/c/${post.channel}`} className="badge bg-accent-soft text-accent">{ch?.name}</Link>
          {post.city && <span>📍 {areaName(post.city, locale)}</span>}
          {post.isSynthetic && <SyntheticBadge t={t} />}
          {post.origin === "ai_draft" && <span className="badge bg-ai-soft text-ai">✦ AI draft · user confirmed</span>}
          {post.origin === "creator_import" && (
            <span className="badge bg-accent-soft text-accent">
              {importDict(locale).provenance}
              {provenance && <> · <a href={provenance.originalUrl} target="_blank" rel="noopener noreferrer nofollow ugc" className="underline">{importDict(locale).originalLink}</a></>}
            </span>
          )}
        </div>
        <h1 className="text-2xl font-bold leading-tight">{post.title}</h1>
        {post.eventStartsAt && (
          <p className="text-sm">🗓 {formatLocal(post.eventStartsAt, locale)}{post.eventEndsAt ? ` – ${formatLocal(post.eventEndsAt, locale)}` : ""}</p>
        )}
        <div className="whitespace-pre-wrap text-[15px] leading-relaxed">{post.body}</div>
        {post.tags.length > 0 && <p className="text-sm text-muted">#{post.tags.join(" #")}</p>}
        <p className="text-xs text-muted">
          {t.post.by} <Link href={`/u/${post.authorHandle}`} className="hover:text-accent">{post.authorName} @{post.authorHandle}</Link> ·{" "}
          {formatLocal(post.createdAt, locale)}
          {post.editedAt && <span title={formatLocal(post.editedAt, locale)}> · {cd.edited}</span>}
        </p>
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
          {viewer && post.status === "active" && (
            <>
              <form action={toggleLikeAction}>
                <input type="hidden" name="postId" value={post.id} />
                <button className={`btn ${post.liked ? "btn-primary" : "btn-ghost"}`}>♥ {t.post.like} {post.likeCount}</button>
              </form>
              <form action={toggleBookmarkAction}>
                <input type="hidden" name="postId" value={post.id} />
                <button className={`btn ${post.bookmarked ? "btn-primary" : "btn-ghost"}`}>☆ {post.bookmarked ? t.post.bookmarked : t.post.bookmark}</button>
              </form>
            </>
          )}
          {isOwner && post.status !== "removed" && (
            <Link href={`/p/${post.id}/edit`} className="btn btn-ghost">{cd.edit}</Link>
          )}
          {isOwner && (
            <form action={deletePostAction}>
              <input type="hidden" name="postId" value={post.id} />
              <button className="btn btn-ghost text-red-700">{t.post.delete}</button>
            </form>
          )}
          {viewer && !isOwner && <ReportForm t={t} targetType="post" targetId={post.id} next={`/p/${post.id}`} />}
          {isModerator(viewer) && <Link href="/admin" className="text-xs text-muted underline">{t.nav.admin}</Link>}
        </div>
      </article>

      <section className="card space-y-3 p-5">
        <h2 className="font-semibold">{t.post.comments} ({comments.length})</h2>
        {comments.length === 0 && <p className="text-sm text-muted">{t.post.noComments}</p>}
        <ul className="space-y-3">
          {comments.map((c) => (
            <li key={c.id} className="border-b border-border pb-2 text-sm last:border-0">
              <div className="flex items-center gap-2 text-xs text-muted">
                <Link href={`/u/${c.authorHandle}`}>@{c.authorHandle}</Link>
                <span>{formatLocal(c.createdAt, locale)}</span>
                {c.isSynthetic && <SyntheticBadge t={t} />}
              </div>
              <p className="mt-1 whitespace-pre-wrap">{c.body}</p>
              {viewer && viewer.id !== c.authorId && (
                <ReportForm t={t} targetType="comment" targetId={c.id} next={`/p/${post.id}`} />
              )}
              {viewer?.id === c.authorId && (
                <form action={deleteCommentAction}>
                  <input type="hidden" name="commentId" value={c.id} />
                  <button className="text-xs text-muted underline hover:text-red-700">{cd.deleteComment}</button>
                </form>
              )}
              {isModerator(viewer) && viewer?.id !== c.authorId && (
                <form action={moderateAction}>
                  <input type="hidden" name="targetType" value="comment" />
                  <input type="hidden" name="targetId" value={c.id} />
                  <input type="hidden" name="action" value="remove" />
                  <button className="text-xs text-red-700 underline">{cd.removeComment}</button>
                </form>
              )}
            </li>
          ))}
        </ul>
        {viewer && post.status === "active" ? (
          <form action={addCommentAction} className="space-y-2">
            <input type="hidden" name="postId" value={post.id} />
            <textarea name="body" required maxLength={2000} rows={3} className="input" placeholder={t.post.addComment} />
            <button className="btn btn-primary">{t.post.commentSubmit}</button>
          </form>
        ) : !viewer ? (
          <Link href={`/account/login?next=/p/${post.id}`} className="text-sm text-accent underline">{t.common.loginRequired}</Link>
        ) : null}
      </section>
    </div>
  );
}

import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { editPostAction } from "@/app/(community)/actions";
import { AreaSelect } from "@/components/area-select";
import { Flash } from "@/components/flash";
import { getDb } from "@/src/db/client";
import { getOwnPostForEdit } from "@/src/domain/posts";
import { AppError } from "@/src/lib/errors";
import { communityDict } from "@/src/lib/i18n/features/community";
import { getDict } from "@/src/lib/i18n/server";
import { getViewer } from "@/src/lib/session";
import { toTorontoLocalInput } from "@/src/lib/time";

export default async function EditPostPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const viewer = await getViewer();
  if (!viewer) redirect(`/account/login?next=/p/${encodeURIComponent(id)}/edit`);
  const { locale, t } = await getDict();
  const c = communityDict(locale);
  let post;
  try {
    post = await getOwnPostForEdit(await getDb(), viewer, id);
  } catch (e) {
    if (e instanceof AppError) notFound();
    throw e;
  }
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-xl font-bold">{c.editTitle}</h1>
      <Flash error={sp.error ? `${t.common.error} (${sp.error})` : null} />
      <p className="rounded-lg bg-accent-soft p-3 text-xs text-accent">{c.editRecheck}</p>
      <form action={editPostAction} className="card space-y-3 p-5">
        <input type="hidden" name="postId" value={post.id} />
        <label className="block">
          <span className="text-xs text-muted">{t.post.title}</span>
          <input name="title" required minLength={2} maxLength={120} className="input" defaultValue={post.title} />
        </label>
        <label className="block">
          <span className="text-xs text-muted">{t.post.body}</span>
          <textarea name="body" required minLength={2} maxLength={8000} rows={8} className="input" defaultValue={post.body} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <AreaSelect name="city" locale={locale} defaultValue={post.city ?? undefined} label={t.post.city} />
          <label className="block">
            <span className="text-xs text-muted">{t.post.tags}</span>
            <input name="tags" className="input" defaultValue={post.tags.join(", ")} />
          </label>
          <label className="block">
            <span className="text-xs text-muted">{t.post.eventStart}</span>
            <input type="datetime-local" name="eventStartsAt" className="input" defaultValue={toTorontoLocalInput(post.eventStartsAt)} />
          </label>
          <label className="block">
            <span className="text-xs text-muted">{t.post.eventEnd}</span>
            <input type="datetime-local" name="eventEndsAt" className="input" defaultValue={toTorontoLocalInput(post.eventEndsAt)} />
          </label>
        </div>
        <div className="flex gap-2">
          <button className="btn btn-primary flex-1" type="submit">{c.save}</button>
          <Link href={`/p/${post.id}`} className="btn btn-ghost">{c.cancel}</Link>
        </div>
      </form>
    </div>
  );
}

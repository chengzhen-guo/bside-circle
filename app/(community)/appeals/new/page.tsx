import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createAppealAction } from "@/app/(community)/actions";
import { Flash } from "@/components/flash";
import { getDb } from "@/src/db/client";
import { getActionForOwner } from "@/src/safety/moderation";
import { AppError } from "@/src/lib/errors";
import { communityDict } from "@/src/lib/i18n/features/community";
import { getDict } from "@/src/lib/i18n/server";
import { getViewer } from "@/src/lib/session";
import { formatLocal } from "@/src/lib/time";

export default async function NewAppealPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string; error?: string; sent?: string }>;
}) {
  const sp = await searchParams;
  const actionId = sp.action ?? "";
  const viewer = await getViewer();
  if (!viewer) redirect(`/account/login?next=${encodeURIComponent(`/appeals/new?action=${actionId}`)}`);
  const { locale, t } = await getDict();
  const c = communityDict(locale);
  let act;
  try {
    act = await getActionForOwner(await getDb(), viewer, actionId);
  } catch (e) {
    if (e instanceof AppError) notFound();
    throw e;
  }
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-xl font-bold">{c.appealTitle}</h1>
      <Flash error={sp.error ? `${t.common.error} (${sp.error})` : null} ok={sp.sent ? c.appealSent : null} />
      <div className="card space-y-1 p-4 text-sm">
        <p>
          {c.originalAction}: <strong>{c.actions[act.action] ?? act.action}</strong> · {act.targetType} · {formatLocal(act.createdAt, locale)}
        </p>
        {act.targetType === "post" && (
          <Link className="text-xs text-accent underline" href={`/p/${encodeURIComponent(act.targetId)}`}>{c.viewPost}</Link>
        )}
      </div>
      {act.hasOpenAppeal ? (
        <p className="card p-4 text-sm text-muted">{c.appealSent}</p>
      ) : (
        <form action={createAppealAction} className="card space-y-3 p-5">
          <p className="text-sm text-muted">{c.appealIntro}</p>
          <input type="hidden" name="actionId" value={act.id} />
          <label className="block">
            <span className="text-xs text-muted">{c.appealStatement}</span>
            <textarea name="statement" required minLength={5} maxLength={2000} rows={5} className="input" />
          </label>
          <button className="btn btn-primary w-full" type="submit">{c.appealSubmit}</button>
        </form>
      )}
    </div>
  );
}

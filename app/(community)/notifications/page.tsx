import Link from "next/link";
import { redirect } from "next/navigation";
import { markAllReadAction } from "@/app/(community)/actions";
import { LoadMore, parseBefore } from "@/components/load-more";
import { getDb } from "@/src/db/client";
import { listNotifications } from "@/src/domain/inbox";
import { communityDict } from "@/src/lib/i18n/features/community";
import { getDict } from "@/src/lib/i18n/server";
import { getViewer } from "@/src/lib/session";
import { formatLocal } from "@/src/lib/time";

const PAGE_SIZE = 30;
/** Actions the owner may appeal. */
const APPEALABLE = new Set(["limit", "remove", "suspend_user", "ban_user"]);

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  const viewer = await getViewer();
  if (!viewer) redirect("/account/login?next=/notifications");
  const cursor = parseBefore((await searchParams).before);
  const { locale } = await getDict();
  const c = communityDict(locale);
  const items = await listNotifications(await getDb(), viewer, { before: cursor, limit: PAGE_SIZE });

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">{c.notifications}</h1>
        {items.some((n) => !n.readAt) && (
          <form action={markAllReadAction}>
            <button className="btn btn-ghost text-xs">{c.markAllRead}</button>
          </form>
        )}
      </div>
      {items.length === 0 && <p className="card p-6 text-sm text-muted">{c.noNotifications}</p>}
      <ul className="space-y-2">
        {items.map((n) => {
          const p = n.payload;
          const postId = p.postId ?? (p.targetType === "post" ? p.targetId : undefined);
          return (
            <li key={n.id} className={`card space-y-1 p-3 text-sm ${n.readAt ? "" : "border-accent"}`}>
              <div className="flex items-center gap-2 text-xs text-muted">
                {!n.readAt && <span className="badge bg-accent text-white">{c.unread}</span>}
                <span>{formatLocal(n.createdAt, locale)}</span>
              </div>
              {n.kind === "comment" ? (
                <p>{c.notifComment}{p.by ? ` · @${p.by}` : ""}</p>
              ) : n.kind === "moderation" ? (
                <p>{c.notifModeration}: <strong>{c.actions[p.action ?? ""] ?? p.action}</strong> ({p.targetType})</p>
              ) : n.kind === "appeal" ? (
                <p>{c.notifAppeal}: <strong>{c.outcomes[p.outcome ?? ""] ?? p.outcome}</strong></p>
              ) : (
                <p>{c.notifOther}</p>
              )}
              <div className="flex gap-3 text-xs">
                {postId && <Link className="text-accent underline" href={`/p/${encodeURIComponent(postId)}`}>{c.viewPost}</Link>}
                {n.kind === "moderation" && p.actionId && APPEALABLE.has(p.action ?? "") && (
                  <Link className="text-accent underline" href={`/appeals/new?action=${encodeURIComponent(p.actionId)}`}>{c.appeal}</Link>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <LoadMore basePath="/notifications" items={items} pageSize={PAGE_SIZE} hasCursor={!!cursor} labels={c} />
    </div>
  );
}

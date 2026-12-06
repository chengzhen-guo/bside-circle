import Link from "next/link";
import { resolveAppealAction } from "@/app/(community)/actions";
import { getDb } from "@/src/db/client";
import { isModerator } from "@/src/domain/actor";
import { communityDict } from "@/src/lib/i18n/features/community";
import { getDict } from "@/src/lib/i18n/server";
import { getViewer } from "@/src/lib/session";
import { formatLocal } from "@/src/lib/time";
import { listOpenAppeals } from "@/src/safety/moderation";

/** Moderator queue of open appeals. Reviewers cannot resolve appeals against their own actions. */
export async function AppealsQueue() {
  const viewer = await getViewer();
  if (!viewer || !isModerator(viewer)) return null;
  const { locale } = await getDict();
  const c = communityDict(locale);
  const items = await listOpenAppeals(await getDb(), viewer);
  return (
    <section className="space-y-3">
      <h2 className="font-semibold">{c.appealsQueue} ({items.length})</h2>
      {items.length === 0 && <p className="text-sm text-muted">{c.noAppeals}</p>}
      {items.map((a) => {
        const own = a.originalModeratorId === viewer.id;
        return (
          <div key={a.id} className="card space-y-2 p-4 text-sm">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span className="badge bg-accent-soft text-accent">{c.actions[a.action] ?? a.action}</span>
              <span>{a.targetType}</span>
              <span>{formatLocal(a.createdAt, locale)}</span>
              {a.targetType === "post" && (
                <Link className="underline" href={`/p/${encodeURIComponent(a.targetId)}`}>/p/{a.targetId}</Link>
              )}
            </div>
            <p className="whitespace-pre-wrap">{a.statement}</p>
            {own ? (
              <p className="text-xs text-muted">reviewer_must_differ</p>
            ) : (
              <div className="flex gap-1">
                {(["upheld", "overturned"] as const).map((outcome) => (
                  <form key={outcome} action={resolveAppealAction}>
                    <input type="hidden" name="appealId" value={a.id} />
                    <input type="hidden" name="outcome" value={outcome} />
                    <button className={`btn btn-ghost px-2 py-1 text-xs ${outcome === "overturned" ? "text-red-700" : ""}`}>
                      {outcome === "upheld" ? c.uphold : c.overturn}
                    </button>
                  </form>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}

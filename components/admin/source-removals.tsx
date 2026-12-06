import { resolveSourceRemovalAction } from "@/app/source-removal/actions";
import { getDb } from "@/src/db/client";
import { isModerator } from "@/src/domain/actor";
import { listOpenRemovalRequests } from "@/src/connectors/source-removal";
import { importDict } from "@/src/lib/i18n/features/import";
import { getDict } from "@/src/lib/i18n/server";
import { getViewer } from "@/src/lib/session";
import { formatLocal } from "@/src/lib/time";

/** Admin panel: open external-content removal requests (ADR-0011). Moderators only. */
export async function SourceRemovals() {
  const viewer = await getViewer();
  if (!isModerator(viewer)) return null;
  const { locale } = await getDict();
  const r = importDict(locale).removal;
  const rows = await listOpenRemovalRequests(await getDb(), viewer);
  return (
    <section className="space-y-3">
      <h2 className="font-semibold">{r.adminTitle} ({rows.length})</h2>
      {rows.length === 0 && <p className="text-sm text-muted">{r.adminNone}</p>}
      {rows.map((q) => (
        <div key={q.id} className="card flex flex-wrap items-center gap-2 p-3 text-sm">
          <span className="badge border border-border font-mono text-xs">{q.source}</span>
          <span className="break-all text-xs">{q.originalUrl}</span>
          {q.requesterEmail && <span className="text-xs text-muted">✉ {q.requesterEmail}</span>}
          <span className="text-xs text-muted">{formatLocal(q.createdAt, locale)}</span>
          <div className="ml-auto flex gap-1">
            <form action={resolveSourceRemovalAction}>
              <input type="hidden" name="requestId" value={q.id} />
              <input type="hidden" name="decision" value="done" />
              <button className="btn btn-ghost px-2 py-1 text-xs text-red-700">{r.done}</button>
            </form>
            <form action={resolveSourceRemovalAction}>
              <input type="hidden" name="requestId" value={q.id} />
              <input type="hidden" name="decision" value="rejected" />
              <button className="btn btn-ghost px-2 py-1 text-xs">{r.reject}</button>
            </form>
          </div>
        </div>
      ))}
    </section>
  );
}

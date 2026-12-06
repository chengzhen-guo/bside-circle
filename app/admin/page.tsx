import Link from "next/link";
import { Flash } from "@/components/flash";
import { desc } from "drizzle-orm";
import { moderateAction, revokeSourceAction } from "@/app/actions";
import { AppealsQueue } from "@/components/admin/appeals-queue";
import { getDb } from "@/src/db/client";
import { auditLogs, sourcePolicies } from "@/src/db/schema";
import { isModerator } from "@/src/domain/actor";
import { listOpenCases } from "@/src/safety/moderation";
import { getDict } from "@/src/lib/i18n/server";
import { getViewer } from "@/src/lib/session";
import { flags } from "@/src/lib/flags";
import { formatLocal } from "@/src/lib/time";
import { SourceRemovals } from "@/components/admin/source-removals";

function ActionButton({ c, action, label, danger }: { c: { id: string; targetType: string; targetId: string }; action: string; label: string; danger?: boolean }) {
  return (
    <form action={moderateAction}>
      <input type="hidden" name="caseId" value={c.id} />
      <input type="hidden" name="targetType" value={c.targetType} />
      <input type="hidden" name="targetId" value={c.targetId} />
      <input type="hidden" name="action" value={action} />
      <button className={`btn btn-ghost px-2 py-1 text-xs ${danger ? "text-red-700" : ""}`}>{label}</button>
    </form>
  );
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const viewer = await getViewer();
  const { locale, t } = await getDict();
  if (!viewer || !isModerator(viewer)) return <p className="card p-6 text-sm">{t.admin.forbidden}</p>;
  const db = await getDb();
  const cases = await listOpenCases(db, viewer);
  const policies = await db.select().from(sourcePolicies).orderBy(sourcePolicies.source);
  const logs = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(30);

  return (
    <div className="space-y-8">
      <Flash error={error ? `${t.common.error} (${error})` : null} />
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">{t.admin.title}</h1>
        <Link href="/admin/metrics" className="text-sm text-accent underline">{locale === "zh-CN" ? "运营指标" : "Ops metrics"}</Link>
        <Link href="/members/review" className="text-sm text-muted underline">{locale === "zh-CN" ? "入会审批" : "Membership review"}</Link>
      </div>

      <section className="space-y-3">
        <h2 className="font-semibold">{t.admin.cases} ({cases.length})</h2>
        {cases.length === 0 && <p className="text-sm text-muted">{t.admin.noReports}</p>}
        {cases.map((c) => (
          <div key={c.id} data-testid="moderation-case" className={`card space-y-2 p-4 ${c.priority === "urgent" ? "border-red-500" : ""}`}>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className={`badge ${c.priority === "urgent" ? "bg-red-600 text-white" : "bg-accent-soft text-accent"}`}>{c.priority}</span>
              <span className="badge bg-ai-soft text-ai">{c.trigger}</span>
              <span className="text-muted">{c.targetType} · {formatLocal(c.createdAt, locale)}</span>
              {c.signals.map((s) => <span key={s} className="badge border border-border">{s}</span>)}
            </div>
            {c.preview && (
              <div className="rounded-lg bg-background p-2 text-sm">
                {c.preview.title && <p className="font-medium">{c.preview.title}</p>}
                <p className="whitespace-pre-wrap text-muted">{c.preview.body}</p>
                {c.targetType === "post" && <Link className="text-xs underline" href={`/p/${c.targetId}`}>/p/{c.targetId}</Link>}
              </div>
            )}
            {c.reports.map((r) => (
              <p key={r.id} className="text-xs text-muted">⚑ {t.report.reasons[r.reason]} {r.details && `— ${r.details}`}</p>
            ))}
            <div className="flex flex-wrap gap-1">
              <ActionButton c={c} action="approve" label={t.admin.approve} />
              <ActionButton c={c} action="dismiss" label={t.admin.dismiss} />
              <ActionButton c={c} action="limit" label={t.admin.limit} />
              <ActionButton c={c} action="remove" label={t.admin.remove} danger />
              <ActionButton c={c} action="suspend_user" label={t.admin.suspend} danger />
              {viewer.role === "admin" && <ActionButton c={c} action="ban_user" label={t.admin.ban} danger />}
            </div>
          </div>
        ))}
      </section>

      <AppealsQueue />

      <section className="space-y-3">
        <h2 className="font-semibold">{t.admin.sources}</h2>
        <p className="text-xs text-muted">FEATURE_EXTERNAL_CONNECTORS = {String(flags.externalConnectors)}</p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted">
              <tr><th className="p-2">source</th><th className="p-2">{t.admin.status}</th><th className="p-2">{t.admin.uses}</th><th className="p-2">notes</th><th /></tr>
            </thead>
            <tbody>
              {policies.map((p) => (
                <tr key={p.id} className="border-t border-border align-top">
                  <td className="p-2 font-mono text-xs">{p.source}</td>
                  <td className="p-2"><span className={`badge ${p.approvalStatus === "approved" ? "bg-green-100 text-green-800" : p.approvalStatus === "revoked" ? "bg-red-100 text-red-800" : "bg-yellow-100 text-yellow-800"}`}>{p.approvalStatus}</span></td>
                  <td className="p-2 text-xs">{p.allowedUses.join(", ") || "—"}</td>
                  <td className="p-2 text-xs text-muted">{p.notes}</td>
                  <td className="p-2">
                    {viewer.role === "admin" && p.approvalStatus === "approved" && (
                      <form action={revokeSourceAction}>
                        <input type="hidden" name="source" value={p.source} />
                        <button className="btn btn-ghost px-2 py-1 text-xs text-red-700">{t.admin.revoke}</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <SourceRemovals />

      <section className="space-y-2">
        <h2 className="font-semibold">{t.admin.audit}</h2>
        <ul className="space-y-1 font-mono text-xs text-muted">
          {logs.map((l) => (
            <li key={l.id}>{formatLocal(l.createdAt, locale)} · {l.action} · {l.targetType}:{l.targetId?.slice(0, 8)}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}

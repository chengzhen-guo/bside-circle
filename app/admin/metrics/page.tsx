import Link from "next/link";
import { getDb } from "@/src/db/client";
import { isModerator } from "@/src/domain/actor";
import { getDict } from "@/src/lib/i18n/server";
import { getViewer } from "@/src/lib/session";
import { getOpsMetrics } from "@/src/ops/metrics";

const pct = (x: number) => `${Math.round(x * 100)}%`;

export default async function MetricsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const viewer = await getViewer();
  const { locale, t } = await getDict();
  if (!viewer || !isModerator(viewer)) return <p className="card p-6 text-sm">{t.admin.forbidden}</p>;
  const days = Math.min(90, Math.max(1, Number((await searchParams).days) || 7));
  const m = await getOpsMetrics(await getDb(), viewer, days);
  const zh = locale === "zh-CN";
  const rows: [string, string | number][] = [
    [zh ? "原生帖子（非示例）" : "Native posts (non-demo)", m.content.nativePosts],
    [zh ? `近 ${days} 天新帖` : `New posts (${days}d)`, m.content.newPosts],
    [zh ? "AI 起草后发布" : "Published from AI drafts", m.content.aiDraftPosts],
    [zh ? "创作者授权导入" : "Creator imports", m.content.creatorImports],
    [zh ? "示例内容" : "Synthetic posts", m.content.syntheticPosts],
    [zh ? "真实用户" : "Real users", m.users.total],
    [zh ? `近 ${days} 天新用户` : `New users (${days}d)`, m.users.newUsers],
    [zh ? "待处理审核" : "Open cases", m.safety.openCases],
    [zh ? "紧急待处理" : "Urgent open", m.safety.urgentOpen],
    [zh ? `近 ${days} 天举报` : `Reports (${days}d)`, m.safety.reports],
    [zh ? "审核处理中位时长（小时）" : "Median hours to resolve", m.safety.medianHoursToResolve ?? "—"],
  ];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">{zh ? "运营指标" : "Ops metrics"}</h1>
        <Link href="/admin" className="text-sm text-muted underline">{t.admin.title}</Link>
        <div className="ml-auto flex gap-1 text-sm">
          {[1, 7, 30].map((d) => (
            <Link key={d} href={`/admin/metrics?days=${d}`} className={`btn px-2 py-1 ${d === days ? "btn-primary" : "btn-ghost"}`}>{d}d</Link>
          ))}
        </div>
      </div>

      <section className="card overflow-x-auto p-4">
        <h2 className="mb-2 font-semibold">{zh ? "检索质量" : "Search quality"}</h2>
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted">
            <tr>
              <th className="p-2">{zh ? "入口" : "Surface"}</th>
              <th className="p-2 text-right">{zh ? "次数" : "Searches"}</th>
              <th className="p-2 text-right">{zh ? "零结果率" : "Zero-result rate"}</th>
              <th className="p-2 text-right">{zh ? "含外部结果" : "With external"}</th>
              <th className="p-2 text-right">avg ms</th>
              <th className="p-2 text-right">p95 ms</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {m.searches.map((s) => (
              <tr key={s.surface} className="border-t border-border">
                <td className="p-2">{s.surface === "ai" ? "Circle AI" : "Classic"}</td>
                <td className="p-2 text-right">{s.total}</td>
                <td className="p-2 text-right">{pct(s.zeroRate)}</td>
                <td className="p-2 text-right">{pct(s.externalShare)}</td>
                <td className="p-2 text-right">{s.avgLatencyMs}</td>
                <td className="p-2 text-right">{s.p95LatencyMs}</td>
              </tr>
            ))}
            {m.searches.length === 0 && <tr><td className="p-2 text-muted" colSpan={6}>—</td></tr>}
          </tbody>
        </table>
        {m.refusedSources.length > 0 && (
          <p className="mt-2 text-xs text-muted">
            {zh ? "被拒绝调用的来源：" : "Refused sources: "}
            {m.refusedSources.map((r) => `${r.source} ×${r.count}`).join(" · ")}
          </p>
        )}
      </section>

      <section className="card p-4">
        <h2 className="mb-2 font-semibold">{zh ? "社区与安全" : "Community & safety"}</h2>
        <table className="w-full text-sm">
          <tbody className="tabular-nums">
            {rows.map(([k, v]) => (
              <tr key={k} className="border-t border-border first:border-0">
                <td className="p-2 text-muted">{k}</td>
                <td className="p-2 text-right font-medium">{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <p className="text-xs text-muted">{zh ? "仅聚合数据，不含原始提问或个人信息。" : "Aggregates only — no raw queries or personal data."}</p>
    </div>
  );
}

import { reportAction } from "@/app/actions";
import type { Dict } from "@/src/lib/i18n";
import { REPORT_REASONS } from "@/src/safety/moderation";

export function ReportForm({ t, targetType, targetId, next }: { t: Dict; targetType: "post" | "comment" | "user"; targetId: string; next: string }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted hover:text-accent">⚑ {t.post.report}</summary>
      <form action={reportAction} className="mt-2 space-y-2 rounded-lg border border-border p-3">
        <input type="hidden" name="targetType" value={targetType} />
        <input type="hidden" name="targetId" value={targetId} />
        <input type="hidden" name="next" value={next} />
        <label className="block">
          <span className="text-xs text-muted">{t.report.reason}</span>
          <select name="reason" className="input" required defaultValue="spam">
            {REPORT_REASONS.map((r) => (
              <option key={r} value={r}>{t.report.reasons[r]}</option>
            ))}
          </select>
        </label>
        <textarea name="details" className="input" rows={2} maxLength={1000} placeholder={t.report.details} />
        <button className="btn btn-ghost" type="submit">{t.report.submit}</button>
      </form>
    </details>
  );
}

import { redirect } from "next/navigation";
import { decideAction } from "../actions";
import { Flash } from "@/components/flash";
import { getDb } from "@/src/db/client";
import { getCoop, listPendingApplications } from "@/src/governance/membership";
import { AppError } from "@/src/lib/errors";
import { flags } from "@/src/lib/flags";
import { membershipDict } from "@/src/lib/i18n/features/membership";
import { getDict } from "@/src/lib/i18n/server";
import { getViewer } from "@/src/lib/session";
import { formatLocal } from "@/src/lib/time";

export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const { locale, t } = await getDict();
  const m = membershipDict(locale);
  if (!flags.membership) return <div className="card p-6 text-sm">{m.disabled}</div>;
  const viewer = await getViewer();
  if (!viewer) redirect("/account/login?next=/members/review");
  const db = await getDb();
  const coop = await getCoop(db);
  if (!coop) return <div className="card p-6 text-sm">{m.disabled}</div>;
  let apps;
  try {
    apps = await listPendingApplications(db, viewer, coop.id);
  } catch (e) {
    if (e instanceof AppError && e.code === "forbidden") return <p className="card p-6 text-sm">{t.admin.forbidden}</p>;
    throw e;
  }
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-xl font-bold">{m.review}</h1>
      <p className="rounded-lg bg-yellow-100 p-3 text-xs text-yellow-900 dark:bg-yellow-900/30 dark:text-yellow-100">{m.notice}</p>
      <Flash error={error ? `${m.error}${error}` : null} />
      {apps.length === 0 && <p className="text-sm text-muted">{m.noPending}</p>}
      {apps.map((a) => (
        <div key={a.id} className="card space-y-2 p-4">
          <p className="text-sm font-medium">{a.displayName} @{a.handle} · {formatLocal(a.submittedAt, locale)}</p>
          <p className="whitespace-pre-wrap text-sm text-muted">{a.statement}</p>
          <form action={decideAction} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="applicationId" value={a.id} />
            <input name="authorityRef" required minLength={3} className="input max-w-xs" placeholder={m.authorityRef} />
            <button name="decision" value="approve" className="btn btn-primary">{m.approve}</button>
            <button name="decision" value="reject" className="btn btn-ghost">{m.reject}</button>
          </form>
        </div>
      ))}
    </div>
  );
}

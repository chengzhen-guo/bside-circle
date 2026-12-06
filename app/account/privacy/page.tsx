import { redirect } from "next/navigation";
import { Flash } from "@/components/flash";
import { privacyDict } from "@/src/lib/i18n/features/privacy";
import { getLocale } from "@/src/lib/i18n/server";
import { getViewer } from "@/src/lib/session";
import { deleteAccountAction } from "./actions";

export default async function PrivacyPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const viewer = await getViewer();
  if (!viewer) redirect("/account/login?next=/account/privacy");
  const p = privacyDict(await getLocale());
  const error = sp.error === "rate_limited" ? p.rateLimited : sp.error ? p.mismatch : null;
  return (
    <div className="mx-auto max-w-lg space-y-4">
      <h1 className="text-xl font-bold">{p.title}</h1>
      <Flash error={error} />
      <section className="card space-y-3 p-5">
        <h2 className="font-semibold">{p.exportTitle}</h2>
        <p className="text-sm text-muted">{p.exportDesc}</p>
        {/* Plain GET download; the route only ever returns the requester's own data. */}
        <a href="/api/account/export" className="btn" download>
          {p.exportCta}
        </a>
      </section>
      <section className="card space-y-3 p-5">
        <h2 className="font-semibold text-red-700 dark:text-red-300">{p.deleteTitle}</h2>
        <p className="text-sm">{p.deleteWarning}</p>
        <p className="text-sm text-muted">{p.deleteRetained}</p>
        <form action={deleteAccountAction} className="space-y-3">
          <label className="block">
            <span className="text-xs text-muted">
              {p.deleteConfirmLabel} <code>{viewer.handle}</code>
            </span>
            <input name="confirmHandle" required autoComplete="off" className="input" />
          </label>
          <button className="btn bg-red-600 text-white hover:bg-red-700">{p.deleteCta}</button>
        </form>
      </section>
    </div>
  );
}

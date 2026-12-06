import { Flash } from "@/components/flash";
import { importDict, importErrorText } from "@/src/lib/i18n/features/import";
import { getDict } from "@/src/lib/i18n/server";
import { requestSourceRemovalAction } from "./actions";

export default async function SourceRemovalPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const sp = await searchParams;
  const { locale } = await getDict();
  const d = importDict(locale);
  const r = d.removal;
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-xl font-bold">{r.title}</h1>
      <p className="rounded-lg bg-accent-soft p-3 text-xs text-accent">{r.intro}</p>
      <Flash error={importErrorText(d, sp.error)} ok={sp.ok ? r.thanks : null} />
      <form action={requestSourceRemovalAction} className="card space-y-3 p-5">
        <label className="block">
          <span className="text-xs text-muted">{r.source}</span>
          <input name="source" required maxLength={40} pattern="[A-Za-z0-9][A-Za-z0-9._\-]*" className="input" list="known-sources" />
          <datalist id="known-sources">
            {["xiaohongshu", "eventbrite", "meetup", "google-places", "reddit", "instagram"].map((s) => <option key={s} value={s} />)}
          </datalist>
        </label>
        <label className="block">
          <span className="text-xs text-muted">{r.url}</span>
          <input name="originalUrl" type="url" required maxLength={2000} className="input" placeholder="https://" />
        </label>
        <label className="block">
          <span className="text-xs text-muted">{r.email}</span>
          <input name="requesterEmail" type="email" maxLength={200} className="input" autoComplete="email" />
        </label>
        <button className="btn btn-primary w-full" type="submit">{r.submit}</button>
      </form>
    </div>
  );
}

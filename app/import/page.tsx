import Link from "next/link";
import { redirect } from "next/navigation";
import { Flash } from "@/components/flash";
import { getDb } from "@/src/db/client";
import { CHANNELS } from "@/src/db/schema";
import { IMPORT_CONSENT_VERSION, listMyImports } from "@/src/connectors/creator-import";
import { importDict, importErrorText } from "@/src/lib/i18n/features/import";
import { getDict } from "@/src/lib/i18n/server";
import { getViewer } from "@/src/lib/session";
import { formatLocal } from "@/src/lib/time";
import { withdrawImportAction } from "./actions";
import { ImportForm } from "./import-form";

export default async function ImportPage({ searchParams }: { searchParams: Promise<{ error?: string; withdrawn?: string }> }) {
  const sp = await searchParams;
  const viewer = await getViewer();
  if (!viewer) redirect("/account/login?next=/import");
  const { locale, t } = await getDict();
  const d = importDict(locale);
  const db = await getDb();
  const mine = await listMyImports(db, viewer);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-xl font-bold">{d.title}</h1>
      <p className="rounded-lg bg-accent-soft p-3 text-xs text-accent">{d.intro}</p>
      <Flash error={importErrorText(d, sp.error)} ok={sp.withdrawn ? d.withdrawnOk : null} />
      <ImportForm
        d={d}
        locale={locale}
        consentVersion={IMPORT_CONSENT_VERSION}
        channels={CHANNELS.map((c) => ({ id: c, name: t.channels[c].name }))}
        labels={{
          channel: t.post.channel,
          city: t.post.city,
          tags: t.post.tags,
          title: t.post.title,
          body: t.post.body,
          visibility: t.post.visibility,
          vis: { public: t.post.visPublic, members: t.post.visMembers, private: t.post.visPrivate },
        }}
      />

      <section className="card space-y-3 p-5">
        <h2 className="font-semibold">{d.mine}</h2>
        {mine.length === 0 && <p className="text-sm text-muted">{d.none}</p>}
        <ul className="space-y-2">
          {mine.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-2 border-b border-border pb-2 text-sm last:border-0">
              <span className="badge border border-border">{m.platform}</span>
              {m.status === "published" && m.postId ? (
                <Link href={`/p/${m.postId}`} className="font-medium hover:text-accent">{m.postTitle}</Link>
              ) : (
                <span className="text-muted line-through">{m.postTitle}</span>
              )}
              <span className="text-xs text-muted">
                {m.status === "withdrawn" ? d.withdrawn : d.published} · {formatLocal(m.withdrawnAt ?? m.consentAt, locale)}
              </span>
              {m.status === "published" && (
                <form action={withdrawImportAction} className="ml-auto">
                  <input type="hidden" name="importId" value={m.id} />
                  <button className="btn btn-ghost px-2 py-1 text-xs text-red-700">{d.withdraw}</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      </section>
      <p className="text-xs text-muted">
        <Link href="/source-removal" className="underline">{d.removalLink}</Link>
      </p>
    </div>
  );
}

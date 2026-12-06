import { redirect } from "next/navigation";
import { createPostAction } from "@/app/actions";
import { AreaSelect } from "@/components/area-select";
import { Flash } from "@/components/flash";
import { CHANNELS } from "@/src/db/schema";
import { getDict } from "@/src/lib/i18n/server";
import { getViewer } from "@/src/lib/session";
import { toTorontoLocalInput } from "@/src/lib/time";

type SP = { error?: string; channel?: string; title?: string; body?: string; city?: string; tags?: string; eventStartsAt?: string; origin?: string };

export default async function NewPostPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const viewer = await getViewer();
  if (!viewer) redirect("/account/login?next=/new");
  const { locale, t } = await getDict();
  const channel = (CHANNELS as readonly string[]).includes(sp.channel ?? "") ? sp.channel : "lifestyle";
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-xl font-bold">{t.nav.newPost}</h1>
      <Flash error={sp.error ? `${t.common.error} (${sp.error})` : null} />
      <p className="rounded-lg bg-accent-soft p-3 text-xs text-accent">{t.post.rules}</p>
      <form action={createPostAction} className="card space-y-3 p-5">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="origin" value={sp.origin === "ai_draft" ? "ai_draft" : "native"} />
        <label className="block">
          <span className="text-xs text-muted">{t.post.channel}</span>
          <select name="channel" className="input" defaultValue={channel}>
            {CHANNELS.map((c) => (
              <option key={c} value={c}>{t.channels[c].name} — {t.channels[c].desc}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-xs text-muted">{t.post.title}</span>
          <input name="title" required minLength={2} maxLength={120} className="input" defaultValue={sp.title} />
        </label>
        <label className="block">
          <span className="text-xs text-muted">{t.post.body}</span>
          <textarea name="body" required minLength={2} maxLength={8000} rows={8} className="input" defaultValue={sp.body} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <AreaSelect name="city" locale={locale} defaultValue={sp.city} label={t.post.city} />
          <label className="block">
            <span className="text-xs text-muted">{t.post.tags}</span>
            <input name="tags" className="input" defaultValue={sp.tags} />
          </label>
          <label className="block">
            <span className="text-xs text-muted">{t.post.eventStart}</span>
            <input type="datetime-local" name="eventStartsAt" className="input" defaultValue={toTorontoLocalInput(sp.eventStartsAt)} />
          </label>
          <label className="block">
            <span className="text-xs text-muted">{t.post.eventEnd}</span>
            <input type="datetime-local" name="eventEndsAt" className="input" />
          </label>
        </div>
        <label className="block">
          <span className="text-xs text-muted">{t.post.visibility}</span>
          <select name="visibility" className="input" defaultValue="public">
            <option value="public">{t.post.visPublic}</option>
            <option value="members">{t.post.visMembers}</option>
            <option value="private">{t.post.visPrivate}</option>
          </select>
        </label>
        <button className="btn btn-primary w-full" type="submit">{t.post.submit}</button>
      </form>
    </div>
  );
}

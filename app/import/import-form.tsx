"use client";

import { useActionState, useState } from "react";
import { AreaSelect } from "@/components/area-select";
import { Flash } from "@/components/flash";
import { importErrorText as errText, type importDict } from "@/src/lib/i18n/features/import";
import { publishImportAction, suggestImportAction, type ImportFormState } from "./actions";

type D = ReturnType<typeof importDict>;


export function ImportForm({
  d,
  locale,
  consentVersion,
  channels,
  labels,
}: {
  d: D;
  locale: string;
  consentVersion: string;
  channels: { id: string; name: string }[];
  labels: { channel: string; city: string; tags: string; title: string; body: string; visibility: string; vis: Record<"public" | "members" | "private", string> };
}) {
  const [step1, suggest, suggesting] = useActionState<ImportFormState, FormData>(suggestImportAction, {});
  const [step2, publish, publishing] = useActionState<ImportFormState, FormData>(publishImportAction, {});
  const [editing, setEditing] = useState(true);
  const s = step1.suggestion;
  const showPreview = !!s && !editing;

  if (!showPreview) {
    return (
      <form
        action={(fd) => {
          setEditing(false);
          return suggest(fd);
        }}
        className="card space-y-3 p-5"
      >
        <Flash error={errText(d, step1.error)} />
        <input type="hidden" name="locale" value={locale} />
        <label className="block">
          <span className="text-xs text-muted">{d.url}</span>
          <input name="url" type="url" required className="input" placeholder="https://www.xiaohongshu.com/explore/…" defaultValue={s?.url} />
        </label>
        <label className="block">
          <span className="text-xs text-muted">{d.postTitle}</span>
          <input name="title" maxLength={120} className="input" defaultValue={s?.title} />
        </label>
        <label className="block">
          <span className="text-xs text-muted">{d.text}</span>
          <textarea name="text" required minLength={2} maxLength={8000} rows={8} className="input" defaultValue={s?.body} />
        </label>
        <button className="btn btn-primary w-full" type="submit" disabled={suggesting}>{d.suggest}</button>
      </form>
    );
  }

  return (
    <form action={publish} className="card space-y-3 p-5">
      <h2 className="font-semibold">{d.previewTitle}</h2>
      <Flash error={errText(d, step2.error)} />
      <p className="rounded-lg bg-ai-soft p-3 text-xs text-ai">✦ {d.aiNote}</p>
      <p className="text-xs text-muted">
        {d.platform}: <span className="badge border border-border">{s.platform}</span> · {s.url}
      </p>
      <p className="text-xs text-muted">{d.summary}: {s.summary}</p>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="url" value={s.url} />
      <input type="hidden" name="consentVersion" value={consentVersion} />
      <label className="block">
        <span className="text-xs text-muted">{labels.channel}</span>
        <select name="channel" className="input" defaultValue={s.channel}>
          {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="text-xs text-muted">{labels.title}</span>
        <input name="title" required minLength={2} maxLength={120} className="input" defaultValue={s.title} />
      </label>
      <label className="block">
        <span className="text-xs text-muted">{labels.body}</span>
        <textarea name="body" required minLength={2} maxLength={8000} rows={8} className="input" defaultValue={s.body} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <AreaSelect name="city" locale={locale} defaultValue={s.city} label={labels.city} />
        <label className="block">
          <span className="text-xs text-muted">{labels.tags}</span>
          <input name="tags" className="input" defaultValue={s.tags.join(", ")} />
        </label>
      </div>
      <label className="block">
        <span className="text-xs text-muted">{labels.visibility}</span>
        <select name="visibility" className="input" defaultValue="public">
          <option value="public">{labels.vis.public}</option>
          <option value="members">{labels.vis.members}</option>
          <option value="private">{labels.vis.private}</option>
        </select>
      </label>
      <label className="flex items-start gap-2 rounded-lg border border-border p-3 text-sm">
        <input type="checkbox" name="consent" required className="mt-1" />
        <span>{d.consent}</span>
      </label>
      <div className="flex gap-2">
        <button type="button" className="btn btn-ghost" onClick={() => setEditing(true)}>{d.back}</button>
        <button className="btn btn-primary flex-1" type="submit" disabled={publishing}>{d.publish}</button>
      </div>
    </form>
  );
}

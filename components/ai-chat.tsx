"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPostAction } from "@/app/actions";
import type { DiscoveryResponse, ExternalCard, NativeCard } from "@/src/ai/discover";
import type { InvitationDraft } from "@/src/ai/draft";
import type { Dict, Locale } from "@/src/lib/i18n";
import { areaById } from "@/src/lib/geo";

type Turn = { id: number; query: string; status: "loading" | "done" | "error"; res?: DiscoveryResponse };

const fmt = (d: string | null, locale: string) =>
  d
    ? new Intl.DateTimeFormat(locale, { timeZone: "America/Toronto", month: "short", day: "numeric", weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(d))
    : "";

const area = (id: string | null, locale: string) => {
  const a = areaById(id);
  return a ? (locale === "zh-CN" ? a.zh : a.en) : (id ?? "");
};

export function AiChat({ locale, t, loggedIn, initialQuery }: { locale: Locale; t: Dict; loggedIn: boolean; initialQuery?: string }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [draft, setDraft] = useState<{ forTurn: number; data: InvitationDraft } | null>(null);
  const nextId = useRef(1);
  const ran = useRef(false);

  async function ask(text: string) {
    const q = text.trim();
    if (!q) return;
    const id = nextId.current++;
    setTurns((ts) => [...ts, { id, query: q, status: "loading" }]);
    setInput("");
    setDraft(null);
    try {
      const r = await fetch("/api/ai/discover", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: q, locale }),
      });
      if (!r.ok) throw new Error(String(r.status));
      const res = (await r.json()) as DiscoveryResponse;
      setTurns((ts) => ts.map((x) => (x.id === id ? { ...x, status: "done", res } : x)));
    } catch {
      setTurns((ts) => ts.map((x) => (x.id === id ? { ...x, status: "error" } : x)));
    }
  }

  async function makeDraft(turn: Turn) {
    const r = await fetch("/api/ai/draft", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: turn.query, locale }),
    });
    if (r.ok) setDraft({ forTurn: turn.id, data: (await r.json()) as InvitationDraft });
  }

  useEffect(() => {
    if (initialQuery && !ran.current) {
      ran.current = true;
      void ask(initialQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  return (
    <div className="space-y-4">
      {turns.length === 0 && (
        <div className="flex flex-wrap gap-2">
          {t.ai.examples.map((ex) => (
            <button key={ex} onClick={() => ask(ex)} className="rounded-full border border-border bg-card px-3 py-1 text-sm hover:border-ai">
              {ex}
            </button>
          ))}
        </div>
      )}

      {turns.map((turn) => (
        <div key={turn.id} className="space-y-3">
          <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-ai px-4 py-2 text-sm text-white">{turn.query}</div>
          {turn.status === "loading" && <p className="text-sm text-muted">{t.ai.thinking}</p>}
          {turn.status === "error" && <p className="text-sm text-red-700">{t.common.error}</p>}
          {turn.res && (
            <Answer
              res={turn.res}
              t={t}
              locale={locale}
              onDraft={() => makeDraft(turn)}
            />
          )}
          {draft?.forTurn === turn.id && <DraftPreview draft={draft.data} t={t} locale={locale} loggedIn={loggedIn} />}
        </div>
      ))}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(input);
        }}
        className="sticky bottom-2 flex gap-2 rounded-xl border border-border bg-card p-2 shadow-sm"
      >
        <input value={input} onChange={(e) => setInput(e.target.value)} maxLength={500} placeholder={t.ai.placeholder} className="input border-0" aria-label={t.ai.placeholder} />
        <button className="btn btn-ai shrink-0 whitespace-nowrap" disabled={!input.trim()}>{t.ai.send}</button>
      </form>
      <p className="text-center text-xs text-muted">{t.ai.disclaimer}</p>
    </div>
  );
}

function Answer({ res, t, locale, onDraft }: { res: DiscoveryResponse; t: Dict; locale: Locale; onDraft: () => void }) {
  const zh = locale === "zh-CN";
  const chips = [
    res.intent.area && `📍 ${zh ? res.intent.area.zh : res.intent.area.en}`,
    res.intent.time && `🗓 ${fmt(res.intent.time.from, locale)} – ${fmt(res.intent.time.to, locale)}`,
    ...res.intent.interests.map((i) => `# ${zh ? i.zh : i.en}`),
  ].filter(Boolean) as string[];
  const refused = res.refused.filter((r) => r.reason !== "feature_disabled");
  return (
    <div className="space-y-3 rounded-2xl rounded-bl-sm border border-border bg-card p-4">
      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 text-xs">
          <span className="text-muted">{t.ai.understood}:</span>
          {chips.map((c) => <span key={c} className="badge bg-ai-soft text-ai">{c}</span>)}
        </div>
      )}

      {res.zeroResult && <p className="text-sm">{t.ai.noResults}</p>}

      {res.native.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-xs font-semibold text-muted">{t.ai.native} · {res.native.length}</h3>
          {res.native.map((c) => <NativeResult key={c.id} c={c} t={t} locale={locale} />)}
        </section>
      )}

      {res.external.length > 0 && (
        <section className="space-y-2" data-testid="ai-external-results">
          <h3 className="text-xs font-semibold text-muted">{t.ai.external} · {res.external.length}</h3>
          <p className="text-xs text-muted">{t.ai.externalNote}</p>
          {res.external.map((c) => <ExternalResult key={`${c.source}:${c.externalId}`} c={c} t={t} locale={locale} />)}
        </section>
      )}

      {refused.length > 0 && (
        <p className="text-xs text-muted">{t.ai.refused} {refused.map((r) => r.source).join(", ")}</p>
      )}

      {res.suggestDraft && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-sm">
          <span>{t.ai.draftOffer}</span>
          <button onClick={onDraft} className="btn btn-ghost">✎ {t.ai.draftCta}</button>
        </div>
      )}
    </div>
  );
}

function NativeResult({ c, t, locale }: { c: NativeCard; t: Dict; locale: Locale }) {
  return (
    <Link href={c.url} className="block rounded-lg border border-border p-3 hover:border-accent">
      <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted">
        <span className="badge bg-accent text-white">{t.ai.nativeBadge}</span>
        <span>{t.channels[c.channel as keyof Dict["channels"]]?.name}</span>
        {c.city && <span>📍 {area(c.city, locale)}</span>}
        {c.eventStartsAt && <span>🗓 {fmt(c.eventStartsAt, locale)}</span>}
        {c.isSynthetic && <span className="badge bg-yellow-100 text-yellow-800">{t.post.synthetic}</span>}
      </div>
      <p className="font-medium">{c.title}</p>
      <p className="line-clamp-2 text-sm text-muted">{c.snippet}</p>
      <p className="mt-1 text-xs text-muted">@{c.authorHandle}</p>
    </Link>
  );
}

function ExternalResult({ c, t, locale }: { c: ExternalCard; t: Dict; locale: Locale }) {
  return (
    <div className="rounded-lg border border-dashed border-border p-3">
      <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted">
        <span className="badge border border-ai text-ai">{t.ai.externalBadge}</span>
        <span>{t.ai.source}: {c.source}</span>
        {c.city && <span>📍 {area(c.city, locale)}</span>}
        {c.startsAt && <span>🗓 {fmt(c.startsAt, locale)}</span>}
        {c.isSynthetic && <span className="badge bg-yellow-100 text-yellow-800">{t.post.synthetic}</span>}
      </div>
      <p className="font-medium">{c.title}</p>
      {c.summary && <p className="text-sm text-muted">{c.summary}</p>}
      <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted">
        <span>{t.ai.verifiedAt} {fmt(c.lastVerifiedAt, locale)}</span>
        <a href={c.originalUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-ai underline">{t.ai.openOriginal} ↗</a>
      </div>
    </div>
  );
}

function DraftPreview({ draft, t, locale, loggedIn }: { draft: InvitationDraft; t: Dict; locale: Locale; loggedIn: boolean }) {
  const [title, setTitle] = useState(draft.title);
  const [body, setBody] = useState(draft.body);
  const params = new URLSearchParams({
    channel: draft.channel,
    title,
    body,
    city: draft.city ?? "",
    tags: draft.tags.join(", "),
    eventStartsAt: draft.eventStartsAt ?? "",
    origin: "ai_draft",
  });
  return (
    <div className="space-y-2 rounded-2xl border-2 border-dashed border-ai bg-ai-soft p-4" data-testid="ai-draft-preview">
      <h3 className="text-sm font-semibold text-ai">✎ {t.ai.draftTitle}</h3>
      <input value={title} onChange={(e) => setTitle(e.target.value)} className="input" maxLength={120} aria-label={t.post.title} />
      <textarea value={body} onChange={(e) => setBody(e.target.value)} className="input" rows={8} maxLength={8000} aria-label={t.post.body} />
      <p className="text-xs text-muted">
        {t.channels[draft.channel].name} {draft.city && `· 📍 ${area(draft.city, locale)}`} {draft.eventStartsAt && `· 🗓 ${fmt(draft.eventStartsAt, locale)}`}
      </p>
      {loggedIn ? (
        <div className="flex flex-wrap gap-2">
          <form action={createPostAction}>
            {Object.entries({ channel: draft.channel, title, body, city: draft.city ?? "", tags: draft.tags.join(","), eventStartsAt: draft.eventStartsAt ?? "", locale, origin: "ai_draft", visibility: "public" }).map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            ))}
            <button className="btn btn-ai">{t.ai.draftConfirm}</button>
          </form>
          <Link href={`/new?${params}`} className="btn btn-ghost">{t.ai.draftEdit}</Link>
        </div>
      ) : (
        <Link href="/account/login?next=/ai" className="text-sm text-ai underline">{t.ai.draftLoginRequired}</Link>
      )}
    </div>
  );
}

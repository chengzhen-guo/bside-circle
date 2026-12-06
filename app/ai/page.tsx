import { AiChat } from "@/components/ai-chat";
import { getDict } from "@/src/lib/i18n/server";
import { getViewer } from "@/src/lib/session";

export const metadata = { title: "Circle AI" };

export default async function AiPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const { locale, t } = await getDict();
  const viewer = await getViewer();
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header>
        <h1 className="text-2xl font-bold text-ai">✦ {t.ai.title}</h1>
        <p className="text-sm text-muted">{t.ai.subtitle}</p>
      </header>
      <AiChat locale={locale} t={t} loggedIn={!!viewer} initialQuery={q?.slice(0, 500)} />
    </div>
  );
}

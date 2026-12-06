import Link from "next/link";
import { logoutAction, setLocaleAction } from "@/app/actions";
import { getDict } from "@/src/lib/i18n/server";
import { getViewer } from "@/src/lib/session";
import { isModerator } from "@/src/domain/actor";
import { NotificationsLink } from "@/components/notifications-link";

export async function SiteHeader() {
  const { locale, t } = await getDict();
  const viewer = await getViewer();
  return (
    <header className="sticky top-0 z-10 border-b border-border bg-background/90 backdrop-blur">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 py-3">
        <Link href="/" className="mr-2 text-lg font-bold tracking-tight">
          B-Side <span className="text-accent">Circle</span>
        </Link>
        <nav className="flex flex-1 flex-wrap items-center gap-1 text-sm">
          <Link href="/" className="rounded-md px-2 py-1 hover:bg-accent-soft">{t.nav.classic}</Link>
          <Link href="/ai" className="rounded-md px-2 py-1 font-medium text-ai hover:bg-ai-soft">✦ {t.nav.ai}</Link>
          <Link href="/search" className="rounded-md px-2 py-1 hover:bg-accent-soft">{t.nav.search}</Link>
          {isModerator(viewer) && (
            <Link href="/admin" className="rounded-md px-2 py-1 hover:bg-accent-soft">{t.nav.admin}</Link>
          )}
        </nav>
        <div className="flex items-center gap-2 text-sm">
          <form action={setLocaleAction}>
            <input type="hidden" name="locale" value={locale === "zh-CN" ? "en-CA" : "zh-CN"} />
            <button className="btn btn-ghost px-2 py-1 text-xs" type="submit">{t.common.switchLang}</button>
          </form>
          {viewer ? (
            <>
              <Link href="/new" className="btn btn-primary py-1">{t.nav.newPost}</Link>
              <Link href="/import" className="rounded-md px-2 py-1 hover:bg-accent-soft">{locale === "zh-CN" ? "导入" : "Import"}</Link>
              <Link href="/bookmarks" className="rounded-md px-2 py-1 hover:bg-accent-soft">{t.nav.bookmarks}</Link>
              <NotificationsLink />

              <Link href={`/u/${viewer.handle}`} className="rounded-md px-2 py-1 hover:bg-accent-soft">{viewer.displayName}</Link>
              <form action={logoutAction}>
                <button className="rounded-md px-2 py-1 text-muted hover:bg-accent-soft" type="submit">{t.nav.logout}</button>
              </form>
            </>
          ) : (
            <>
              <Link href="/account/login" className="rounded-md px-2 py-1 hover:bg-accent-soft">{t.nav.login}</Link>
              <Link href="/account/register" className="btn btn-primary py-1">{t.nav.register}</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

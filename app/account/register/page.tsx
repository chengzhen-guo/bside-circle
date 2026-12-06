import Link from "next/link";
import { registerAction } from "@/app/actions";
import { Flash } from "@/components/flash";
import { getDict } from "@/src/lib/i18n/server";

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const { locale, t } = await getDict();
  const err = sp.error?.startsWith("conflict") ? t.auth.exists : sp.error ? t.common.error : null;
  return (
    <div className="mx-auto max-w-sm space-y-4">
      <h1 className="text-xl font-bold">{t.auth.registerTitle}</h1>
      <Flash error={err} />
      <form action={registerAction} className="card space-y-3 p-5">
        <input type="hidden" name="locale" value={locale} />
        <label className="block"><span className="text-xs text-muted">{t.auth.email}</span><input name="email" type="email" required autoComplete="email" className="input" /></label>
        <label className="block"><span className="text-xs text-muted">{t.auth.password}</span><input name="password" type="password" required minLength={10} autoComplete="new-password" className="input" /></label>
        <label className="block"><span className="text-xs text-muted">{t.auth.handle}</span><input name="handle" required pattern="[a-zA-Z0-9_]{3,24}" className="input" /></label>
        <label className="block"><span className="text-xs text-muted">{t.auth.displayName}</span><input name="displayName" required maxLength={40} className="input" /></label>
        <label className="flex items-start gap-2 text-xs text-muted"><input type="checkbox" name="consent" required className="mt-0.5" /> {t.auth.consent}</label>
        <button className="btn btn-primary w-full">{t.auth.registerCta}</button>
      </form>
      <p className="text-center text-sm text-muted">{t.auth.haveAccount} <Link href="/account/login" className="text-accent underline">{t.auth.loginCta}</Link></p>
    </div>
  );
}

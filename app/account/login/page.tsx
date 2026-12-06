import Link from "next/link";
import { loginAction } from "@/app/actions";
import { Flash } from "@/components/flash";
import { getDict } from "@/src/lib/i18n/server";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const sp = await searchParams;
  const { t } = await getDict();
  const err = sp.error?.startsWith("rate_limited") ? t.auth.rateLimited : sp.error?.startsWith("forbidden") ? t.auth.banned : sp.error ? t.auth.invalid : null;
  return (
    <div className="mx-auto max-w-sm space-y-4">
      <h1 className="text-xl font-bold">{t.auth.loginTitle}</h1>
      <Flash error={err} />
      <form action={loginAction} className="card space-y-3 p-5">
        <input type="hidden" name="next" value={sp.next ?? "/"} />
        <label className="block"><span className="text-xs text-muted">{t.auth.email}</span><input name="email" type="email" required autoComplete="email" className="input" /></label>
        <label className="block"><span className="text-xs text-muted">{t.auth.password}</span><input name="password" type="password" required autoComplete="current-password" className="input" /></label>
        <button className="btn btn-primary w-full">{t.auth.loginCta}</button>
      </form>
      <p className="text-center text-sm text-muted">{t.auth.noAccount} <Link href="/account/register" className="text-accent underline">{t.auth.registerCta}</Link></p>
    </div>
  );
}

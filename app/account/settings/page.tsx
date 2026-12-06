import Link from "next/link";
import { redirect } from "next/navigation";
import { privacyDict } from "@/src/lib/i18n/features/privacy";
import { updateProfileAction } from "@/app/actions";
import { AreaSelect } from "@/components/area-select";
import { Flash } from "@/components/flash";
import { getDb } from "@/src/db/client";
import { getProfileByHandle } from "@/src/domain/profiles";
import { getDict } from "@/src/lib/i18n/server";
import { getViewer } from "@/src/lib/session";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const viewer = await getViewer();
  if (!viewer) redirect("/account/login?next=/account/settings");
  const { locale, t } = await getDict();
  const p = await getProfileByHandle(await getDb(), viewer, viewer.handle);
  return (
    <div className="mx-auto max-w-lg space-y-4">
      <h1 className="text-xl font-bold">{t.profile.edit}</h1>
      <Flash error={sp.error ? t.common.error : null} />
      <form action={updateProfileAction} className="card space-y-3 p-5">
        <label className="block"><span className="text-xs text-muted">{t.auth.displayName}</span><input name="displayName" required maxLength={40} defaultValue={p.displayName} className="input" /></label>
        <label className="block"><span className="text-xs text-muted">{t.profile.bio}</span><textarea name="bio" maxLength={500} rows={3} defaultValue={p.bio} className="input" /></label>
        <AreaSelect name="city" locale={locale} defaultValue={p.city} label={t.post.city} />
        <label className="block"><span className="text-xs text-muted">{t.profile.interests}</span><input name="interests" defaultValue={p.interests.join(", ")} className="input" /></label>
        <button className="btn btn-primary">{t.profile.save}</button>
      </form>
      <Link href="/account/privacy" className="text-sm underline">{privacyDict(locale).link}</Link>
    </div>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { applyAction } from "./actions";
import { Flash } from "@/components/flash";
import { getDb } from "@/src/db/client";
import { getCoop, hasOrgRole, listRequiredDocuments, myMembershipStatus } from "@/src/governance/membership";
import { flags } from "@/src/lib/flags";
import { membershipDict } from "@/src/lib/i18n/features/membership";
import { getDict } from "@/src/lib/i18n/server";
import { getViewer } from "@/src/lib/session";
import { formatLocal } from "@/src/lib/time";

export const metadata = { title: "Member Centre" };

export default async function MembersPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const { locale } = await getDict();
  const m = membershipDict(locale);
  if (!flags.membership) return <div className="card mx-auto max-w-xl p-6 text-sm">{m.disabled}</div>;
  const viewer = await getViewer();
  if (!viewer) redirect("/account/login?next=/members");
  const db = await getDb();
  const coop = await getCoop(db);
  if (!coop) return <div className="card p-6 text-sm">{m.disabled}</div>;
  const [status, docs, reviewer] = await Promise.all([
    myMembershipStatus(db, viewer, coop.id),
    listRequiredDocuments(db, coop.id),
    hasOrgRole(db, viewer.id, coop.id, ["owner", "admin", "membership_reviewer"]),
  ]);
  const pending = status.applications.some((a) => a.status === "pending_review");

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-xl font-bold">{m.title} · {coop.name}</h1>
      <p className="rounded-lg bg-yellow-100 p-3 text-xs text-yellow-900 dark:bg-yellow-900/30 dark:text-yellow-100">{m.notice}</p>
      <Flash error={error ? `${m.error}${error}` : null} />
      <section className="card p-4">
        <h2 className="font-semibold">{m.status}</h2>
        <p className="mt-1 text-sm">{status.member ? `✅ ${m.member}` : m.notMember}</p>
        {reviewer && <Link href="/members/review" className="mt-2 inline-block text-sm text-accent underline">{m.review}</Link>}
      </section>
      {status.applications.length > 0 && (
        <section className="card p-4">
          <h2 className="font-semibold">{m.applications}</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {status.applications.map((a) => (
              <li key={a.id}>{m.states[a.status]} · {formatLocal(a.submittedAt ?? a.createdAt, locale)}</li>
            ))}
          </ul>
        </section>
      )}
      {!status.member && !pending && (
        <form action={applyAction} className="card space-y-3 p-4">
          <h2 className="font-semibold">{m.apply}</h2>
          <textarea name="statement" required minLength={10} maxLength={2000} rows={4} className="input" placeholder={m.statement} />
          <p className="text-sm text-muted">{m.documents}</p>
          {docs.map((d) => (
            <label key={d.id} className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="doc" value={d.id} required className="mt-1" />
              <span>{m.accept}: <b>{m.kinds[d.kind]}</b> <span className="text-xs text-muted">({d.version}, {d.locale})</span></span>
            </label>
          ))}
          <button className="btn btn-primary">{m.submit}</button>
        </form>
      )}
    </div>
  );
}

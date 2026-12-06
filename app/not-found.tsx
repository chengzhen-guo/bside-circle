import Link from "next/link";
import { getDict } from "@/src/lib/i18n/server";

export default async function NotFound() {
  const { t } = await getDict();
  return (
    <div className="card mx-auto max-w-md p-8 text-center">
      <p className="text-4xl">404</p>
      <p className="mt-2 text-sm text-muted">{t.post.deleted}</p>
      <Link href="/" className="btn btn-ghost mt-4">{t.common.back}</Link>
    </div>
  );
}

import Link from "next/link";
import { getDb } from "@/src/db/client";
import { unreadCount } from "@/src/domain/inbox";
import { communityDict } from "@/src/lib/i18n/features/community";
import { getDict } from "@/src/lib/i18n/server";
import { getViewer } from "@/src/lib/session";

/** Header link to /notifications with an unread-count badge. */
export async function NotificationsLink() {
  const viewer = await getViewer();
  if (!viewer) return null;
  const { locale } = await getDict();
  const n = await unreadCount(await getDb(), viewer);
  const label = communityDict(locale).notifications;
  return (
    <Link href="/notifications" className="relative rounded-md px-2 py-1 hover:bg-accent-soft" aria-label={n ? `${label} (${n})` : label}>
      {label}
      {n > 0 && (
        <span className="ml-1 inline-block min-w-5 rounded-full bg-accent px-1.5 text-center text-xs font-semibold text-white">
          {n > 99 ? "99+" : n}
        </span>
      )}
    </Link>
  );
}

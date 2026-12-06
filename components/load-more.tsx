import Link from "next/link";

/** Parse a `?before=` cursor (ISO createdAt). Invalid values are ignored. */
export function parseBefore(raw: string | undefined): Date | undefined {
  if (!raw) return undefined;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/** Link-based "load more" for createdAt-cursor listings. */
export function LoadMore({
  basePath,
  items,
  pageSize,
  hasCursor,
  labels,
}: {
  basePath: string;
  items: { createdAt: Date }[];
  pageSize: number;
  hasCursor: boolean;
  labels: { loadMore: string; backToLatest: string };
}) {
  const last = items.at(-1);
  const more = items.length >= pageSize && last;
  if (!more && !hasCursor) return null;
  return (
    <div className="flex justify-center gap-3 text-sm">
      {hasCursor && <Link href={basePath} className="btn btn-ghost">{labels.backToLatest}</Link>}
      {more && (
        <Link href={`${basePath}?before=${encodeURIComponent(new Date(last.createdAt).toISOString())}`} className="btn btn-ghost">
          {labels.loadMore}
        </Link>
      )}
    </div>
  );
}

import { notFound } from "next/navigation";
import { FeedView } from "@/components/feed-view";
import { CHANNELS } from "@/src/db/schema";

export default async function ChannelPage({
  params,
  searchParams,
}: {
  params: Promise<{ channel: string }>;
  searchParams: Promise<{ before?: string }>;
}) {
  const { channel } = await params;
  const { before } = await searchParams;
  if (!(CHANNELS as readonly string[]).includes(channel)) notFound();
  return <FeedView channel={channel} before={before} />;
}

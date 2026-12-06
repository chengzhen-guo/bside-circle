import { notFound } from "next/navigation";
import { FeedView } from "@/components/feed-view";
import { CHANNELS } from "@/src/db/schema";

export default async function ChannelPage({ params }: { params: Promise<{ channel: string }> }) {
  const { channel } = await params;
  if (!(CHANNELS as readonly string[]).includes(channel)) notFound();
  return <FeedView channel={channel} />;
}

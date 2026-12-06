import { FeedView } from "@/components/feed-view";

export default async function Home({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  const { before } = await searchParams;
  return <FeedView before={before} />;
}

import { z } from "zod";
import { draftInvitation } from "@/src/ai/draft";
import { getDb } from "@/src/db/client";
import { handle } from "@/src/lib/api";
import { AppError } from "@/src/lib/errors";
import { rateLimit } from "@/src/lib/rate-limit";
import { clientKey, getViewer } from "@/src/lib/session";

const body = z.object({ text: z.string().trim().min(1).max(500), locale: z.enum(["zh-CN", "en-CA"]) });

/** Returns a draft only. Publishing requires the user to confirm via the normal post form. */
export async function POST(req: Request) {
  return handle(async () => {
    const viewer = await getViewer();
    if (!rateLimit(`draft:${viewer?.id ?? (await clientKey())}`, 20, 60_000)) throw new AppError("rate_limited");
    const { text, locale } = body.parse(await req.json());
    return draftInvitation(text, locale, new Date(), { db: await getDb(), userId: viewer?.id ?? null });
  });
}

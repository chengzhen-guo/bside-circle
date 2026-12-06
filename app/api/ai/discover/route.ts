import { z } from "zod";
import { discover } from "@/src/ai/discover";
import { getDb } from "@/src/db/client";
import { handle } from "@/src/lib/api";
import { AppError } from "@/src/lib/errors";
import { rateLimit } from "@/src/lib/rate-limit";
import { clientKey, getViewer } from "@/src/lib/session";

const body = z.object({ text: z.string().trim().min(1).max(500), locale: z.enum(["zh-CN", "en-CA"]) });

export async function POST(req: Request) {
  return handle(async () => {
    const viewer = await getViewer();
    if (!rateLimit(`discover:${viewer?.id ?? (await clientKey())}`, 30, 60_000)) throw new AppError("rate_limited");
    const input = body.parse(await req.json());
    return discover(await getDb(), viewer, input);
  });
}

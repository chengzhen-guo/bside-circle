import { AppError } from "@/src/lib/errors";
import { rateLimit } from "@/src/lib/rate-limit";

/** Per-user write limits (anti-spam / anti-harassment). Single-process MVP; Redis in P1. */
const LIMITS = {
  post: { limit: 10, windowMs: 10 * 60_000 },
  comment: { limit: 30, windowMs: 10 * 60_000 },
  report: { limit: 20, windowMs: 60 * 60_000 },
  import: { limit: 10, windowMs: 60 * 60_000 },
  data_request: { limit: 5, windowMs: 24 * 60 * 60_000 },
} as const;
export type WriteKind = keyof typeof LIMITS;

export function assertWithinLimits(userId: string, kind: WriteKind) {
  const { limit, windowMs } = LIMITS[kind];
  if (!rateLimit(`${kind}:${userId}`, limit, windowMs)) throw new AppError("rate_limited", kind);
}

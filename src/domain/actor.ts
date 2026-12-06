import { AppError } from "@/src/lib/errors";

/** The authenticated viewer; `null` means anonymous. */
export interface Actor {
  id: string;
  role: "user" | "moderator" | "admin";
  status: "active" | "suspended" | "banned" | "deleted";
  handle: string;
  displayName: string;
  locale: "zh-CN" | "en-CA";
}
export type Viewer = Actor | null;

export function requireActive(viewer: Viewer): Actor {
  if (!viewer) throw new AppError("unauthenticated");
  if (viewer.status !== "active") throw new AppError("forbidden", "account_restricted");
  return viewer;
}

export function isModerator(viewer: Viewer): boolean {
  return !!viewer && viewer.status === "active" && (viewer.role === "moderator" || viewer.role === "admin");
}

export function requireModerator(viewer: Viewer): Actor {
  const a = requireActive(viewer);
  if (!isModerator(a)) throw new AppError("forbidden");
  return a;
}

export function requireAdmin(viewer: Viewer): Actor {
  const a = requireActive(viewer);
  if (a.role !== "admin") throw new AppError("forbidden");
  return a;
}

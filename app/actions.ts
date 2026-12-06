"use server";

/**
 * Server Actions shared by Classic Circle and Circle AI. Each one re-resolves the
 * viewer from the session cookie and delegates to the domain layer, which enforces
 * permissions server-side. Next.js checks the Origin header for actions (CSRF).
 */
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/src/db/client";
import { login, logout, register } from "@/src/domain/auth";
import { addComment, createPost, deleteOwnPost, splitTags, toggleBookmark, toggleLike } from "@/src/domain/posts";
import { toggleFollow, updateProfile } from "@/src/domain/profiles";
import { applyModeration, createReport, type ModerationActionKind } from "@/src/safety/moderation";
import { requireAdmin } from "@/src/domain/actor";
import { revokeSource } from "@/src/connectors/gateway";
import { audit } from "@/src/safety/audit";
import { AppError } from "@/src/lib/errors";
import { isLocale, LOCALE_COOKIE } from "@/src/lib/i18n";
import { fromTorontoLocal } from "@/src/lib/time";
import { clearSessionCookie, clientKey, getViewer, SESSION_COOKIE, setSessionCookie } from "@/src/lib/session";

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};

/** Only allow same-site relative redirects. */
function safeNext(raw: string, fallback = "/") {
  return raw.startsWith("/") && !raw.startsWith("//") ? raw : fallback;
}

function errorCode(e: unknown): string {
  if (e instanceof AppError) return e.message === e.code ? e.code : `${e.code}:${e.message}`;
  if (e && typeof e === "object" && "issues" in e) return "invalid";
  throw e;
}

/* ───────────── Locale ───────────── */

export async function setLocaleAction(formData: FormData) {
  const locale = str(formData, "locale");
  if (isLocale(locale)) {
    (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 365 * 24 * 3600, sameSite: "lax" });
  }
  redirect(safeNext(str(formData, "next")));
}

/* ───────────── Auth ───────────── */

export async function loginAction(formData: FormData) {
  const db = await getDb();
  const next = safeNext(str(formData, "next"));
  let session;
  try {
    session = await login(db, str(formData, "email"), str(formData, "password"), await clientKey());
  } catch (e) {
    redirect(`/account/login?error=${encodeURIComponent(errorCode(e))}&next=${encodeURIComponent(next)}`);
  }
  await setSessionCookie(session.token, session.expiresAt);
  redirect(next);
}

export async function registerAction(formData: FormData) {
  const db = await getDb();
  try {
    const locale = str(formData, "locale");
    await register(db, {
      email: str(formData, "email"),
      password: str(formData, "password"),
      handle: str(formData, "handle"),
      displayName: str(formData, "displayName"),
      locale: isLocale(locale) ? locale : "zh-CN",
      consent: (formData.get("consent") === "on") as true,
    });
  } catch (e) {
    redirect(`/account/register?error=${encodeURIComponent(errorCode(e))}`);
  }
  const session = await login(db, str(formData, "email"), str(formData, "password"), await clientKey());
  await setSessionCookie(session.token, session.expiresAt);
  redirect("/");
}

export async function logoutAction() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (token) await logout(await getDb(), token);
  await clearSessionCookie();
  redirect("/");
}

/* ───────────── Posts ───────────── */

function postInput(formData: FormData) {
  const locale = str(formData, "locale");
  return {
    channel: str(formData, "channel") as never,
    title: str(formData, "title"),
    body: str(formData, "body"),
    city: str(formData, "city") || null,
    tags: splitTags(str(formData, "tags")),
    eventStartsAt: localDateTime(str(formData, "eventStartsAt")),
    eventEndsAt: localDateTime(str(formData, "eventEndsAt")),
    visibility: (str(formData, "visibility") || "public") as "public" | "members" | "private",
    locale: isLocale(locale) ? locale : "zh-CN",
  } as const;
}

/** `<input type="datetime-local">` values are interpreted as America/Toronto wall-clock time. */
function localDateTime(v: string): string | null {
  if (!v) return null;
  if (/[zZ]$|[+-]\d\d:\d\d$/.test(v)) return v; // already an ISO instant (e.g. from an AI draft)
  return fromTorontoLocal(v)?.toISOString() ?? null;
}

export async function createPostAction(formData: FormData) {
  const db = await getDb();
  const viewer = await getViewer();
  if (!viewer) redirect("/account/login?next=/new");
  let id: string;
  try {
    const origin = str(formData, "origin") === "ai_draft" ? "ai_draft" : "native";
    const { post } = await createPost(db, viewer, { ...postInput(formData), origin });
    id = post.id;
  } catch (e) {
    redirect(`/new?error=${encodeURIComponent(errorCode(e))}`);
  }
  revalidatePath("/");
  redirect(`/p/${id}`);
}

export async function deletePostAction(formData: FormData) {
  await deleteOwnPost(await getDb(), await getViewer(), str(formData, "postId"));
  revalidatePath("/");
  redirect("/");
}

export async function toggleLikeAction(formData: FormData) {
  const id = str(formData, "postId");
  await toggleLike(await getDb(), await getViewer(), id);
  revalidatePath(`/p/${id}`);
}

export async function toggleBookmarkAction(formData: FormData) {
  const id = str(formData, "postId");
  await toggleBookmark(await getDb(), await getViewer(), id);
  revalidatePath(`/p/${id}`);
}

export async function addCommentAction(formData: FormData) {
  const id = str(formData, "postId");
  try {
    await addComment(await getDb(), await getViewer(), id, str(formData, "body"));
  } catch (e) {
    redirect(`/p/${id}?error=${encodeURIComponent(errorCode(e))}`);
  }
  revalidatePath(`/p/${id}`);
}

export async function reportAction(formData: FormData) {
  const targetType = str(formData, "targetType") as "post" | "comment" | "user";
  const targetId = str(formData, "targetId");
  const back = safeNext(str(formData, "next"));
  try {
    await createReport(await getDb(), await getViewer(), {
      targetType,
      targetId,
      reason: str(formData, "reason") as never,
      details: str(formData, "details"),
    });
  } catch (e) {
    redirect(`${back}?error=${encodeURIComponent(errorCode(e))}`);
  }
  redirect(`${back}?reported=1`);
}

/* ───────────── Profiles ───────────── */

export async function toggleFollowAction(formData: FormData) {
  await toggleFollow(await getDb(), await getViewer(), str(formData, "userId"));
  revalidatePath(`/u/${str(formData, "handle")}`);
}

export async function updateProfileAction(formData: FormData) {
  const viewer = await getViewer();
  try {
    await updateProfile(await getDb(), viewer, {
      displayName: str(formData, "displayName"),
      bio: str(formData, "bio"),
      city: str(formData, "city") || null,
      interests: splitTags(str(formData, "interests")),
    });
  } catch (e) {
    redirect(`/account/settings?error=${encodeURIComponent(errorCode(e))}`);
  }
  redirect(`/u/${viewer!.handle}`);
}

/* ───────────── Admin ───────────── */

export async function moderateAction(formData: FormData) {
  await applyModeration(await getDb(), await getViewer(), {
    caseId: str(formData, "caseId") || undefined,
    targetType: str(formData, "targetType") as "post" | "comment" | "user",
    targetId: str(formData, "targetId"),
    action: str(formData, "action") as ModerationActionKind,
    reason: str(formData, "reason"),
  });
  revalidatePath("/admin");
}

export async function revokeSourceAction(formData: FormData) {
  const db = await getDb();
  const admin = requireAdmin(await getViewer());
  const source = str(formData, "source");
  await revokeSource(db, source);
  await audit(db, { actorId: admin.id, action: "source.revoke", targetType: "source", targetId: source });
  revalidatePath("/admin");
}

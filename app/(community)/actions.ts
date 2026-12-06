"use server";

/**
 * Server Actions for community completeness (edit, comment delete, notifications, appeals).
 * Each re-resolves the viewer from the session and delegates to the domain layer.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/src/db/client";
import { markAllRead } from "@/src/domain/inbox";
import { deleteOwnComment, editPost, splitTags } from "@/src/domain/posts";
import { createAppeal, resolveAppeal } from "@/src/safety/moderation";
import { AppError } from "@/src/lib/errors";
import { fromTorontoLocal } from "@/src/lib/time";
import { getViewer } from "@/src/lib/session";

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};

function errorCode(e: unknown): string {
  if (e instanceof AppError) return e.message === e.code ? e.code : `${e.code}:${e.message}`;
  if (e && typeof e === "object" && "issues" in e) return "invalid";
  throw e;
}

function localDateTime(v: string): string | null {
  if (!v) return null;
  return fromTorontoLocal(v)?.toISOString() ?? null;
}

export async function editPostAction(formData: FormData) {
  const id = str(formData, "postId");
  try {
    await editPost(await getDb(), await getViewer(), id, {
      title: str(formData, "title"),
      body: str(formData, "body"),
      city: str(formData, "city") || null,
      tags: splitTags(str(formData, "tags")),
      eventStartsAt: localDateTime(str(formData, "eventStartsAt")),
      eventEndsAt: localDateTime(str(formData, "eventEndsAt")),
    });
  } catch (e) {
    redirect(`/p/${encodeURIComponent(id)}/edit?error=${encodeURIComponent(errorCode(e))}`);
  }
  revalidatePath("/");
  redirect(`/p/${encodeURIComponent(id)}`);
}

export async function deleteCommentAction(formData: FormData) {
  const postId = await deleteOwnComment(await getDb(), await getViewer(), str(formData, "commentId"));
  revalidatePath(`/p/${postId}`);
}

export async function markAllReadAction() {
  await markAllRead(await getDb(), await getViewer());
  revalidatePath("/notifications");
}

export async function createAppealAction(formData: FormData) {
  const actionId = str(formData, "actionId");
  try {
    await createAppeal(await getDb(), await getViewer(), actionId, str(formData, "statement"));
  } catch (e) {
    redirect(`/appeals/new?action=${encodeURIComponent(actionId)}&error=${encodeURIComponent(errorCode(e))}`);
  }
  redirect(`/appeals/new?action=${encodeURIComponent(actionId)}&sent=1`);
}

export async function resolveAppealAction(formData: FormData) {
  const outcome = str(formData, "outcome") === "overturned" ? "overturned" : "upheld";
  try {
    await resolveAppeal(await getDb(), await getViewer(), str(formData, "appealId"), outcome);
  } catch (e) {
    redirect(`/admin?error=${encodeURIComponent(errorCode(e))}`);
  }
  revalidatePath("/admin");
}

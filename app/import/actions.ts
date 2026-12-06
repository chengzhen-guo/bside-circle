"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/src/db/client";
import {
  IMPORT_CONSENT_VERSION,
  publishImport,
  suggestImport,
  withdrawImport,
  type ImportSuggestion,
} from "@/src/connectors/creator-import";
import { AppError } from "@/src/lib/errors";
import { isLocale } from "@/src/lib/i18n";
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

export interface ImportFormState {
  error?: string;
  suggestion?: ImportSuggestion;
}

/** Step 1: validate the link (never fetched) and build an editable AI-assisted preview. */
export async function suggestImportAction(_prev: ImportFormState, formData: FormData): Promise<ImportFormState> {
  const viewer = await getViewer();
  if (!viewer) return { error: "unauthenticated" };
  const locale = str(formData, "locale");
  try {
    const suggestion = await suggestImport({
      url: str(formData, "url"),
      title: str(formData, "title"),
      text: str(formData, "text"),
      locale: isLocale(locale) ? locale : "zh-CN",
    });
    return { suggestion };
  } catch (e) {
    return { error: errorCode(e) };
  }
}

/** Step 2: explicit confirmation + consent → publish. */
export async function publishImportAction(prev: ImportFormState, formData: FormData): Promise<ImportFormState> {
  const db = await getDb();
  const locale = str(formData, "locale");
  let postId: string;
  try {
    const { post } = await publishImport(db, await getViewer(), {
      url: str(formData, "url"),
      consent: (formData.get("consent") === "on") as true,
      consentVersion: str(formData, "consentVersion") as typeof IMPORT_CONSENT_VERSION,
      channel: str(formData, "channel") as never,
      title: str(formData, "title"),
      body: str(formData, "body"),
      city: str(formData, "city") || null,
      tags: str(formData, "tags"),
      visibility: (str(formData, "visibility") || "public") as "public",
      locale: isLocale(locale) ? locale : "zh-CN",
    });
    postId = post.id;
  } catch (e) {
    return { ...prev, error: errorCode(e) };
  }
  revalidatePath("/");
  redirect(`/p/${postId}`);
}

export async function withdrawImportAction(formData: FormData) {
  const db = await getDb();
  try {
    await withdrawImport(db, await getViewer(), str(formData, "importId"));
  } catch (e) {
    redirect(`/import?error=${encodeURIComponent(errorCode(e))}`);
  }
  revalidatePath("/");
  redirect("/import?withdrawn=1");
}

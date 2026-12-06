"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/src/db/client";
import { createRemovalRequest, resolveRemovalRequest } from "@/src/connectors/source-removal";
import { AppError } from "@/src/lib/errors";
import { clientKey, getViewer } from "@/src/lib/session";

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};

function errorCode(e: unknown): string {
  if (e instanceof AppError) return e.message === e.code ? e.code : `${e.code}:${e.message}`;
  if (e && typeof e === "object" && "issues" in e) return "invalid";
  throw e;
}

/** Public: no login required. Rate-limited per client key in the domain layer. */
export async function requestSourceRemovalAction(formData: FormData) {
  const db = await getDb();
  try {
    await createRemovalRequest(
      db,
      {
        source: str(formData, "source"),
        originalUrl: str(formData, "originalUrl"),
        requesterEmail: str(formData, "requesterEmail"),
      },
      await clientKey(),
    );
  } catch (e) {
    redirect(`/source-removal?error=${encodeURIComponent(errorCode(e))}`);
  }
  redirect("/source-removal?ok=1");
}

/** Moderator decision: done (purge matching cache) or rejected. */
export async function resolveSourceRemovalAction(formData: FormData) {
  const db = await getDb();
  const decision = str(formData, "decision") === "done" ? "done" : "rejected";
  try {
    await resolveRemovalRequest(db, await getViewer(), str(formData, "requestId"), decision);
  } catch (e) {
    redirect(`/admin?error=${encodeURIComponent(errorCode(e))}`);
  }
  revalidatePath("/admin");
  redirect("/admin");
}

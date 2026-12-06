"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/src/db/client";
import { decideApplication, getCoop, startApplication, submitApplication } from "@/src/governance/membership";
import { AppError } from "@/src/lib/errors";
import { getViewer } from "@/src/lib/session";

const s = (f: FormData, k: string) => (typeof f.get(k) === "string" ? (f.get(k) as string) : "");
const code = (e: unknown) => (e instanceof AppError ? e.message : "invalid");

export async function applyAction(formData: FormData) {
  const db = await getDb();
  const viewer = await getViewer();
  const coop = await getCoop(db);
  if (!coop) redirect("/members?error=no_org");
  try {
    const app = await startApplication(db, viewer, coop.id, s(formData, "statement"));
    await submitApplication(db, viewer, app.id, formData.getAll("doc").map(String));
  } catch (e) {
    redirect(`/members?error=${encodeURIComponent(code(e))}`);
  }
  revalidatePath("/members");
  redirect("/members");
}

export async function decideAction(formData: FormData) {
  const db = await getDb();
  try {
    await decideApplication(db, await getViewer(), s(formData, "applicationId"), s(formData, "decision") === "approve" ? "approve" : "reject", s(formData, "authorityRef"));
  } catch (e) {
    redirect(`/members/review?error=${encodeURIComponent(code(e))}`);
  }
  revalidatePath("/members/review");
}

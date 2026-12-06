"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/src/db/client";
import { deleteMyAccount } from "@/src/domain/privacy";
import { AppError } from "@/src/lib/errors";
import { clearSessionCookie, getViewer } from "@/src/lib/session";

export async function deleteAccountAction(formData: FormData) {
  const confirmation = formData.get("confirmHandle");
  try {
    await deleteMyAccount(await getDb(), await getViewer(), typeof confirmation === "string" ? confirmation : "");
  } catch (e) {
    if (e instanceof AppError) {
      if (e.code === "unauthenticated") redirect("/account/login?next=/account/privacy");
      redirect(`/account/privacy?error=${e.code === "rate_limited" ? "rate_limited" : "mismatch"}`);
    }
    throw e;
  }
  await clearSessionCookie();
  redirect("/");
}

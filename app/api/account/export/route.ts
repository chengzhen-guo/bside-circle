import { NextResponse } from "next/server";
import { getDb } from "@/src/db/client";
import { exportMyData } from "@/src/domain/privacy";
import { AppError, httpStatus } from "@/src/lib/errors";
import { getViewer } from "@/src/lib/session";

/** Right of access: JSON download of the requester's own data (ADR-0012). */
export async function GET() {
  try {
    const data = await exportMyData(await getDb(), await getViewer());
    const date = data.generatedAt.slice(0, 10);
    return new NextResponse(JSON.stringify(data, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="bside-circle-export-${date}.json"`,
        "Cache-Control": "no-store, private",
      },
    });
  } catch (e) {
    if (e instanceof AppError) return NextResponse.json({ error: e.code }, { status: httpStatus(e.code) });
    console.error(e);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}

import "server-only";
import { NextResponse } from "next/server";
import { AppError, httpStatus } from "./errors";

/** Uniform JSON error handling for route handlers. */
export async function handle<T>(fn: () => Promise<T>) {
  try {
    return NextResponse.json(await fn());
  } catch (e) {
    if (e instanceof AppError) return NextResponse.json({ error: e.code }, { status: httpStatus(e.code) });
    if (e && typeof e === "object" && "issues" in e) return NextResponse.json({ error: "invalid" }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { deleteCurrentSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    await deleteCurrentSession();
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[auth/logout] Error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

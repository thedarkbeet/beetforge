import { NextResponse } from "next/server";

import { apiError } from "@/src/lib/api-errors";
import { deleteSession } from "@/src/lib/auth/sessions";
import { logServerError } from "@/src/lib/server-log";

export async function POST() {
  try {
    await deleteSession();
    return NextResponse.json({ ok: true }, { status: 200 });
  }
  catch (error) {
    logServerError("auth.logout", error);
    return apiError("INTERNAL_ERROR", "server error");
  }
}

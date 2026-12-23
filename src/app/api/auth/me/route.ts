import { NextResponse } from "next/server";

import { apiError } from "@/src/lib/api-errors";
import { getCurrentUser } from "@/src/lib/auth/sessions";
import { logServerError } from "@/src/lib/server-log";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ user }, { status: 200 });
  }
  catch (error) {
    logServerError("auth.me", error);
    return apiError("INTERNAL_ERROR", "server error");
  }
}

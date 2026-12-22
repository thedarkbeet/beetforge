import { NextResponse } from "next/server";

import { apiError } from "@/src/lib/api-errors";
import { getCurrentUser } from "@/src/lib/auth/sessions";
import { setGoalCompletion } from "@/src/server/goals/set-completion";

/** Accepts exactly `{"isCompleted": boolean}`. Anything else is ambiguous. */
function parseCompletion(body: unknown): boolean | null {
  if (typeof body !== "object" || body === null || Array.isArray(body))
    return null;
  const keys = Object.keys(body);
  const value = (body as { isCompleted?: unknown }).isCompleted;
  return keys.length === 1 && keys[0] === "isCompleted" && typeof value === "boolean" ? value : null;
}

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ goalId: string }> },
) {
  try {
    const user = await getCurrentUser();
    if (!user)
      return apiError("UNAUTHORIZED", "Unauthorized");

    const { goalId } = await ctx.params;
    const isCompleted = parseCompletion(await req.json().catch(() => null));
    if (isCompleted === null)
      return apiError("INVALID_INPUT", "Send exactly {\"isCompleted\": true} or {\"isCompleted\": false}", "isCompleted");

    const outcome = await setGoalCompletion(user.id, goalId, isCompleted);
    if (outcome.status === "not_found")
      return apiError("NOT_FOUND", "Goal not found");
    if (outcome.status === "archived")
      return apiError("ARCHIVED_RESOURCE", "Restore the goal or its skill before changing it");

    return NextResponse.json(outcome.result, { status: 200 });
  }
  catch {
    return apiError("INTERNAL_ERROR", "server error");
  }
}

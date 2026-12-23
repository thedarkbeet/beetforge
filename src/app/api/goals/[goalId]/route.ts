import { NextResponse } from "next/server";

import { apiError } from "@/src/lib/api-errors";
import { getCurrentUser } from "@/src/lib/auth/sessions";
import { logServerError } from "@/src/lib/server-log";
import { parseGoalCommand, updateGoal } from "@/src/server/goals/update-goal";

/** Accepts exactly one command: `{"isCompleted": boolean}`, `{"goalName": string}` or `{"archived": boolean}`. */
export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ goalId: string }> },
) {
  try {
    const user = await getCurrentUser();
    if (!user)
      return apiError("UNAUTHORIZED", "Unauthorized");

    const { goalId } = await ctx.params;
    const command = parseGoalCommand(await req.json().catch(() => null));
    if (command === null)
      return apiError("INVALID_INPUT", "Send exactly one of {\"isCompleted\": boolean}, {\"goalName\": string} or {\"archived\": boolean}");
    if ("error" in command)
      return apiError("INVALID_INPUT", command.error, command.field);

    const outcome = await updateGoal(user.id, goalId, command);
    if (outcome.status === "not_found")
      return apiError("NOT_FOUND", "Goal not found");
    if (outcome.status === "archived")
      return apiError("ARCHIVED_RESOURCE", "Restore the goal or its skill before changing it");

    return NextResponse.json(outcome.result, { status: 200 });
  }
  catch (error) {
    logServerError("goals.update", error);
    return apiError("INTERNAL_ERROR", "server error");
  }
}

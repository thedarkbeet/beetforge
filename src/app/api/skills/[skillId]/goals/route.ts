import { NextResponse } from "next/server";

import { apiError } from "@/src/lib/api-errors";
import { getCurrentUser } from "@/src/lib/auth/sessions";
import { logServerError } from "@/src/lib/server-log";
import { createGoal } from "@/src/server/goals/create-goal";
import { parseNewGoal } from "@/src/server/goals/new-goal";

export async function POST(
  req: Request,
  ctx: { params: Promise<{ skillId: string }> },
) {
  try {
    const user = await getCurrentUser();
    if (!user)
      return apiError("UNAUTHORIZED", "Unauthorized");

    const { skillId } = await ctx.params;
    const input = parseNewGoal(await req.json().catch(() => null));

    const outcome = await createGoal(user.id, skillId, input);
    if (outcome.status === "not_found")
      return apiError("NOT_FOUND", "Skill not found");
    if (outcome.status === "archived")
      return apiError("ARCHIVED_RESOURCE", "Restore the skill before adding goals");
    if (outcome.status === "invalid")
      return apiError("INVALID_INPUT", outcome.error, outcome.field);

    return NextResponse.json({ goal: outcome.goal }, { status: 201 });
  }
  catch (error) {
    logServerError("goals.create", error);
    return apiError("INTERNAL_ERROR", "server error");
  }
}

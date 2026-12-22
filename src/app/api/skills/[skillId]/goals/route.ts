import { NextResponse } from "next/server";

import { apiError } from "@/src/lib/api-errors";
import { getCurrentUser } from "@/src/lib/auth/sessions";
import { prisma } from "@/src/lib/prisma";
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

    const skill = await prisma.skill.findFirst({
      where: { id: skillId, userId: user.id },
      select: { archivedAt: true },
    });

    if (!skill)
      return apiError("NOT_FOUND", "Skill not found");
    if (skill.archivedAt)
      return apiError("ARCHIVED_RESOURCE", "Restore the skill before adding goals");

    const parsed = parseNewGoal(await req.json().catch(() => null));
    if (!parsed.ok)
      return apiError("INVALID_INPUT", parsed.error, parsed.field);

    const goal = await prisma.goal.create({
      data: {
        userId: user.id,
        skillId,
        goalName: parsed.value.goalName,
      },
      select: {
        id: true,
        goalName: true,
        isCompleted: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ goal }, { status: 201 });
  }
  catch {
    return apiError("INTERNAL_ERROR", "server error");
  }
}

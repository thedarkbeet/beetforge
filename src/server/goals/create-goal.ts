import type { NewGoalInput, Parsed } from "@/src/server/goals/new-goal";

import { prisma } from "@/src/lib/prisma";

const createdGoalSelect = { id: true, goalName: true, isCompleted: true, createdAt: true } as const;

export type CreateGoalOutcome
  = | { status: "ok"; goal: { id: string; goalName: string; isCompleted: boolean; createdAt: Date } }
    | { status: "not_found" }
    | { status: "archived" }
    | { status: "invalid"; error: string; field: string };

/**
 * Adds a goal to a skill the user owns. The skill row is locked like every
 * other write to the skill, so an archive that commits first is seen here and
 * a goal is never created under an archived skill (BF-12). Ownership and the
 * archive state are reported before invalid input (docs/API.md).
 */
export async function createGoal(userId: string, skillId: string, input: Parsed<NewGoalInput>): Promise<CreateGoalOutcome> {
  return prisma.$transaction(async (tx) => {
    const [skill] = await tx.$queryRaw<{ archivedAt: Date | null }[]>`
      SELECT "archivedAt" FROM "Skill" WHERE id = ${skillId} AND "userId" = ${userId} FOR UPDATE`;
    if (!skill)
      return { status: "not_found" };
    if (skill.archivedAt)
      return { status: "archived" };
    if (!input.ok)
      return { status: "invalid", error: input.error, field: input.field };

    const goal = await tx.goal.create({
      data: { userId, skillId, goalName: input.value.goalName },
      select: createdGoalSelect,
    });
    return { status: "ok", goal };
  });
}

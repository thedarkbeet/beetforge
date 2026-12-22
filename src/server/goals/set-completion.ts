import type { SkillProgress } from "@/src/entities/progression/rules";

import { XP_BY_RANK } from "@/src/entities/progression/rules";
import { prisma } from "@/src/lib/prisma";
import { progressForSkill } from "@/src/server/progress";

export const goalViewSelect = {
  id: true,
  skillId: true,
  goalName: true,
  isCompleted: true,
  completedAt: true,
  archivedAt: true,
} as const;

export type GoalView = {
  id: string;
  skillId: string;
  goalName: string;
  isCompleted: boolean;
  completedAt: Date | null;
  archivedAt: Date | null;
};

export type GoalResult = {
  goal: GoalView;
  progress: SkillProgress;
  changed: boolean;
  xpDelta: number;
};

export type SetCompletionOutcome
  = | { status: "ok"; result: GoalResult }
    | { status: "not_found" }
    | { status: "archived" };

/**
 * Sets a goal's completion to an explicit state (BF-07, docs/GAMIFICATION.md).
 *
 * Ownership is checked through the parent skill. Writes to one skill are
 * serialized by locking its row, then the goal is re-read inside the same
 * transaction, so duplicate or concurrent requests grant one reward. The first
 * completion freezes `rewardRank/rewardXp`; reopening keeps them, and completing
 * again restores the same amount. Repeating the current state changes nothing.
 */
export async function setGoalCompletion(
  userId: string,
  goalId: string,
  isCompleted: boolean,
): Promise<SetCompletionOutcome> {
  return prisma.$transaction(async (tx) => {
    const owned = await tx.goal.findFirst({
      where: { id: goalId, skill: { userId } },
      select: { skillId: true },
    });
    if (!owned)
      return { status: "not_found" };

    // Serialize all completion changes for this skill.
    await tx.$queryRaw`SELECT id FROM "Skill" WHERE id = ${owned.skillId} FOR UPDATE`;

    const goal = await tx.goal.findUniqueOrThrow({
      where: { id: goalId },
      select: {
        ...goalViewSelect,
        rewardXp: true,
        skill: { select: { rank: true, archivedAt: true } },
      },
    });
    if (goal.archivedAt || goal.skill.archivedAt)
      return { status: "archived" };

    const { rewardXp, skill, ...current } = goal;
    if (current.isCompleted === isCompleted) {
      const progress = await progressForSkill(tx, current.skillId);
      return { status: "ok", result: { goal: current, progress, changed: false, xpDelta: 0 } };
    }

    // Completing freezes the reward once; reopening keeps it dormant.
    // Integrity constraints guarantee a reward on every completed goal.
    const reward = rewardXp ?? XP_BY_RANK[skill.rank];
    const view = await tx.goal.update({
      where: { id: goalId },
      data: isCompleted
        ? { isCompleted: true, completedAt: new Date(), ...(rewardXp === null && { rewardRank: skill.rank, rewardXp: reward }) }
        : { isCompleted: false, completedAt: null },
      select: goalViewSelect,
    });

    const progress = await progressForSkill(tx, view.skillId);
    const xpDelta = isCompleted ? reward : -reward;
    return { status: "ok", result: { goal: view, progress, changed: true, xpDelta } };
  });
}

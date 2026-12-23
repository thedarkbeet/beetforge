import type { SkillProgressView } from "@/src/server/progress";

import { XP_BY_RANK } from "@/src/entities/progression/rules";
import { GOAL_NAME_MAX, tooLong } from "@/src/entities/skill/limits";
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
  progress: SkillProgressView;
  changed: boolean;
  xpDelta: number;
};

/** Exactly one command per request (docs/API.md). */
export type GoalCommand
  = | { kind: "complete"; isCompleted: boolean }
    | { kind: "rename"; goalName: string }
    | { kind: "archive"; archived: boolean };

export type UpdateGoalOutcome
  = | { status: "ok"; result: GoalResult }
    | { status: "not_found" }
    | { status: "archived" };

/**
 * Parses a goal PATCH body. It must hold exactly one command:
 * `{"isCompleted": boolean}`, `{"goalName": string}` or `{"archived": boolean}`. Anything else is
 * ambiguous and returns null.
 */
export function parseGoalCommand(body: unknown): GoalCommand | { error: string; field: string } | null {
  if (typeof body !== "object" || body === null || Array.isArray(body))
    return null;
  const keys = Object.keys(body);
  if (keys.length !== 1)
    return null;
  const [key] = keys;
  const value = (body as Record<string, unknown>)[key];

  if (key === "isCompleted")
    return typeof value === "boolean" ? { kind: "complete", isCompleted: value } : null;
  if (key === "archived")
    return typeof value === "boolean" ? { kind: "archive", archived: value } : null;
  if (key === "goalName") {
    const goalName = typeof value === "string" ? value.trim() : "";
    if (!goalName)
      return { error: "Goal name is required", field: "goalName" };
    if (goalName.length > GOAL_NAME_MAX)
      return { error: tooLong("Goal name", GOAL_NAME_MAX), field: "goalName" };
    return { kind: "rename", goalName };
  }
  return null;
}

/**
 * Applies one command to a goal (BF-07, BF-09; docs/GAMIFICATION.md).
 *
 * Ownership is checked on the goal and its parent skill. Writes to one skill are
 * serialized by locking its row, then the goal is re-read inside the same
 * transaction, so duplicate or concurrent requests grant one reward. The first
 * completion freezes `rewardRank/rewardXp`; reopening keeps them, and completing
 * again restores the same amount. Renaming never changes credit. Archiving
 * (BF-10) only hides the goal: a completed goal keeps its credit. Repeating the
 * current state changes nothing. Under an archived skill every command is
 * rejected; an archived goal accepts only `archived:false` (restore).
 */
export async function updateGoal(
  userId: string,
  goalId: string,
  command: GoalCommand,
): Promise<UpdateGoalOutcome> {
  return prisma.$transaction(async (tx) => {
    // Both owner columns must match the session (SECURITY ownership transition).
    const owned = await tx.goal.findFirst({
      where: { id: goalId, userId, skill: { userId } },
      select: { skillId: true },
    });
    if (!owned)
      return { status: "not_found" };

    // Serialize all changes for this skill.
    await tx.$queryRaw`SELECT id FROM "Skill" WHERE id = ${owned.skillId} FOR UPDATE`;

    const goal = await tx.goal.findUniqueOrThrow({
      where: { id: goalId },
      select: {
        ...goalViewSelect,
        rewardXp: true,
        skill: { select: { rank: true, archivedAt: true } },
      },
    });
    if (goal.skill.archivedAt || (goal.archivedAt && command.kind !== "archive"))
      return { status: "archived" };

    const { rewardXp, skill, ...current } = goal;
    const unchanged = async () => ({
      status: "ok" as const,
      result: { goal: current, progress: await progressForSkill(tx, current.skillId), changed: false, xpDelta: 0 },
    });

    if (command.kind === "archive") {
      if ((current.archivedAt !== null) === command.archived)
        return unchanged();
      const view = await tx.goal.update({
        where: { id: goalId },
        data: { archivedAt: command.archived ? new Date() : null },
        select: goalViewSelect,
      });
      return { status: "ok", result: { goal: view, progress: await progressForSkill(tx, view.skillId), changed: true, xpDelta: 0 } };
    }

    if (command.kind === "rename") {
      if (current.goalName === command.goalName)
        return unchanged();
      const view = await tx.goal.update({ where: { id: goalId }, data: { goalName: command.goalName }, select: goalViewSelect });
      return { status: "ok", result: { goal: view, progress: await progressForSkill(tx, view.skillId), changed: true, xpDelta: 0 } };
    }

    const { isCompleted } = command;
    if (current.isCompleted === isCompleted)
      return unchanged();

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

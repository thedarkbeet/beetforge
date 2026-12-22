import type { Rank } from "@/src/entities/rank/types";
import type { NewGoalInput, Parsed } from "@/src/server/goals/new-goal";

import { progressFromTotals } from "@/src/entities/progression/rules";
import { prisma } from "@/src/lib/prisma";
import { parseNewGoal } from "@/src/server/goals/new-goal";
import { goalViewSelect } from "@/src/server/goals/set-completion";

const RANKS: readonly Rank[] = ["S", "A", "B", "C"];

export const skillViewSelect = {
  id: true,
  skillName: true,
  description: true,
  rank: true,
  archivedAt: true,
  createdAt: true,
} as const;

export type CreateSkillInput = {
  skillName: string;
  description: string | null;
  rank: Rank;
  goals: NewGoalInput[];
};

/**
 * Validates a complete skill draft before anything is written (BF-08).
 * The skill fields keep their earlier coercion; `goals` is optional and every
 * entry must be a valid NewGoal. The first invalid field is reported.
 */
export function parseCreateSkill(body: unknown): Parsed<CreateSkillInput> {
  const input = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;

  const skillName = String(input.skillName ?? "").trim();
  if (!skillName)
    return { ok: false, field: "skillName", error: "Skill name is required" };

  const rank = String(input.rank ?? "B").toUpperCase() as Rank;
  if (!RANKS.includes(rank))
    return { ok: false, field: "rank", error: "Invalid rank" };

  const description = input.description != null ? String(input.description).trim() || null : null;

  const rawGoals = input.goals ?? [];
  if (!Array.isArray(rawGoals))
    return { ok: false, field: "goals", error: "Goals must be an array" };

  const goals: NewGoalInput[] = [];
  for (const [index, raw] of rawGoals.entries()) {
    const goal = parseNewGoal(raw, `goals[${index}]`);
    if (!goal.ok)
      return goal;
    goals.push(goal.value);
  }

  return { ok: true, value: { skillName, description, rank, goals } };
}

/**
 * Saves the skill and its initial goals in one nested write, which Prisma runs
 * in a single transaction: either everything is stored or nothing is.
 * Goals are stamped one millisecond apart so the list keeps the draft order;
 * a shared timestamp would make ordering by `createdAt` ambiguous.
 */
export async function createSkillWithGoals(userId: string, input: CreateSkillInput) {
  const now = Date.now();
  const skill = await prisma.skill.create({
    data: {
      userId,
      skillName: input.skillName,
      description: input.description,
      rank: input.rank,
      createdAt: new Date(now),
      goals: {
        create: input.goals.map((goal, index) => ({
          userId,
          goalName: goal.goalName,
          createdAt: new Date(now + index),
        })),
      },
    },
    select: {
      ...skillViewSelect,
      goals: { orderBy: { createdAt: "asc" }, select: goalViewSelect },
    },
  });

  // New goals start open, so a new skill has no credit yet.
  return { ...skill, progress: progressFromTotals(0, 0) };
}

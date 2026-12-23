import type { Rank } from "@/src/entities/rank/types";
import type { NewGoalInput, Parsed } from "@/src/server/goals/new-goal";

import { progressFromTotals } from "@/src/entities/progression/rules";
import { DESCRIPTION_MAX, DRAFT_GOALS_MAX, SKILL_NAME_MAX, tooLong } from "@/src/entities/skill/limits";
import { prisma } from "@/src/lib/prisma";
import { parseNewGoal } from "@/src/server/goals/new-goal";
import { skillViewSelect } from "@/src/server/skills/skill-view";

const RANKS: readonly Rank[] = ["S", "A", "B", "C"];

export type CreateSkillInput = {
  skillName: string;
  description: string | null;
  rank: Rank;
  goals: NewGoalInput[];
};

const CREATE_FIELDS = ["skillName", "description", "rank", "goals"];

/**
 * Validates a complete skill draft before anything is written (BF-08).
 * Fields must have their documented types (BF-12): nothing is coerced, and
 * any other field, such as an owner ID or progress, is rejected. `goals` is
 * optional and every entry must be a valid NewGoal. The first invalid field
 * is reported.
 */
export function parseCreateSkill(body: unknown): Parsed<CreateSkillInput> {
  if (typeof body !== "object" || body === null || Array.isArray(body))
    return { ok: false, field: "", error: "Send a JSON object describing the skill" };
  const input = body as Record<string, unknown>;

  const unknown = Object.keys(input).find(key => !CREATE_FIELDS.includes(key));
  if (unknown)
    return { ok: false, field: unknown, error: `Unknown skill field: ${unknown}` };

  const skillName = typeof input.skillName === "string" ? input.skillName.trim() : "";
  if (!skillName)
    return { ok: false, field: "skillName", error: "Skill name is required" };
  if (skillName.length > SKILL_NAME_MAX)
    return { ok: false, field: "skillName", error: tooLong("Skill name", SKILL_NAME_MAX) };

  // Omitted or null rank defaults to B; the handler uppercases it.
  const rank = input.rank == null ? "B" : typeof input.rank === "string" ? input.rank.toUpperCase() as Rank : null;
  if (!rank || !RANKS.includes(rank))
    return { ok: false, field: "rank", error: "Invalid rank" };

  if (input.description != null && typeof input.description !== "string")
    return { ok: false, field: "description", error: "Description must be a string or null" };
  const description = input.description?.trim() || null;
  if (description && description.length > DESCRIPTION_MAX)
    return { ok: false, field: "description", error: tooLong("Description", DESCRIPTION_MAX) };

  const rawGoals = input.goals ?? [];
  if (!Array.isArray(rawGoals))
    return { ok: false, field: "goals", error: "Goals must be an array" };
  if (rawGoals.length > DRAFT_GOALS_MAX)
    return { ok: false, field: "goals", error: `Add at most ${DRAFT_GOALS_MAX} goals at once` };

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
    select: skillViewSelect,
  });

  // New goals start open, so a new skill has no credit yet.
  return { ...skill, progress: { ...progressFromTotals(0, 0), archivedCredits: 0 } };
}

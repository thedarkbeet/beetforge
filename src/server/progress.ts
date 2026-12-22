import type { SkillProgress } from "@/src/entities/progression/rules";
import type { Prisma, PrismaClient } from "@/src/generated/prisma/client";

import { progressFromTotals } from "@/src/entities/progression/rules";

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Derived progress for the given skills in one grouped query: credited goals
 * are all completed goals, including archived ones, and XP is the sum of their
 * frozen rewards. Legacy `Skill.level/currentXp/nextLevelXp` are never read.
 * The caller must have scoped `skillIds` to the session user.
 */
export async function progressBySkill(db: Db, skillIds: readonly string[]): Promise<Map<string, SkillProgress>> {
  const rows = skillIds.length === 0
    ? []
    : await db.goal.groupBy({
        by: ["skillId"],
        where: { skillId: { in: [...skillIds] }, isCompleted: true },
        _count: { _all: true },
        _sum: { rewardXp: true },
      });

  const totals = new Map(rows.map(row => [row.skillId, row]));
  return new Map(skillIds.map((skillId) => {
    const row = totals.get(skillId);
    return [skillId, progressFromTotals(row?._count._all ?? 0, row?._sum.rewardXp ?? 0)];
  }));
}

export async function progressForSkill(db: Db, skillId: string): Promise<SkillProgress> {
  return (await progressBySkill(db, [skillId])).get(skillId)!;
}

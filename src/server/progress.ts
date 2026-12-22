import type { SkillProgress } from "@/src/entities/progression/rules";
import type { Prisma, PrismaClient } from "@/src/generated/prisma/client";

import { progressFromTotals } from "@/src/entities/progression/rules";

type Db = PrismaClient | Prisma.TransactionClient;

/** `Progress` in docs/API.md: the rules' result plus the archived share of the credit. */
export type SkillProgressView = SkillProgress & {
  /** Credited goals that are individually archived. They still count above. */
  archivedCredits: number;
};

/**
 * Derived progress for the given skills in two grouped queries: credited goals
 * are all completed goals, including archived ones, and XP is the sum of their
 * frozen rewards. Legacy `Skill.level/currentXp/nextLevelXp` are never read.
 * The caller must have scoped `skillIds` to the session user.
 */
export async function progressBySkill(db: Db, skillIds: readonly string[]): Promise<Map<string, SkillProgressView>> {
  if (skillIds.length === 0)
    return new Map();

  // Sequential on purpose: `db` may be an interactive transaction.
  const where = { skillId: { in: [...skillIds] }, isCompleted: true };
  const rows = await db.goal.groupBy({ by: ["skillId"], where, _count: { _all: true }, _sum: { rewardXp: true } });
  const archivedRows = await db.goal.groupBy({ by: ["skillId"], where: { ...where, archivedAt: { not: null } }, _count: { _all: true } });

  const totals = new Map(rows.map(row => [row.skillId, row]));
  const archived = new Map(archivedRows.map(row => [row.skillId, row._count._all]));
  return new Map(skillIds.map((skillId) => {
    const row = totals.get(skillId);
    const progress = progressFromTotals(row?._count._all ?? 0, row?._sum.rewardXp ?? 0);
    return [skillId, { ...progress, archivedCredits: archived.get(skillId) ?? 0 }];
  }));
}

export async function progressForSkill(db: Db, skillId: string): Promise<SkillProgressView> {
  return (await progressBySkill(db, [skillId])).get(skillId)!;
}

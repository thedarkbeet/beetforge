import type { SkillProgress } from "../../src/entities/progression/rules";
import type { PrismaClient, Rank } from "../../src/generated/prisma/client";

import { computeProgress, XP_BY_RANK } from "../../src/entities/progression/rules";

/**
 * Reward backfill for completed goals saved before rewards were frozen (BF-05).
 *
 * Policy (approved 2026-12-21): a completed goal with neither `rewardRank` nor
 * `rewardXp` receives the current rank of its skill and that rank's rate.
 * `completedAt` stays null because historical completion times are unknown.
 * Rows that already have a reward, or only half of one, are never modified.
 */

const RANKS: readonly Rank[] = ["S", "A", "B", "C"];

export type SkillBackfillPreview = {
  skillId: string;
  userId: string;
  rank: Rank;
  legacy: { level: number; currentXp: number };
  completed: number;
  missingRewards: number;
  /** Progress from goals that already carry a reward. */
  before: SkillProgress;
  /** Progress after the backfill fills the missing rewards. */
  after: SkillProgress;
};

export type BackfillPreview = {
  /** Goals whose owner differs from their skill's owner. Blocks the backfill. */
  mismatchedGoals: number;
  /** Goals with only one of rewardRank and rewardXp. Blocks the backfill. */
  partialRewards: number;
  /** Completed goals the backfill would update. */
  pendingGoals: number;
  skills: SkillBackfillPreview[];
};

export type BackfillResult = {
  updated: number;
  byRank: Record<Rank, number>;
};

type Db = Pick<PrismaClient, "$queryRaw" | "goal" | "skill">;

async function countMismatchedGoals(db: Db): Promise<number> {
  const rows = await db.$queryRaw<{ count: number }[]>`
    SELECT COUNT(*)::int AS count
    FROM "Goal" AS g
    JOIN "Skill" AS s ON s.id = g."skillId"
    WHERE g."userId" <> s."userId"`;
  return rows[0]?.count ?? 0;
}

function countPartialRewards(db: Db): Promise<number> {
  return db.goal.count({
    where: {
      OR: [
        { rewardRank: null, rewardXp: { not: null } },
        { rewardRank: { not: null }, rewardXp: null },
      ],
    },
  });
}

/** Read-only. Shows what the backfill would change for every skill. */
export async function previewRewardBackfill(db: Db): Promise<BackfillPreview> {
  const [mismatchedGoals, partialRewards, skills] = await Promise.all([
    countMismatchedGoals(db),
    countPartialRewards(db),
    db.skill.findMany({
      orderBy: [{ userId: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        userId: true,
        rank: true,
        level: true,
        currentXp: true,
        goals: {
          where: { isCompleted: true },
          select: { rewardRank: true, rewardXp: true },
        },
      },
    }),
  ]);

  let pendingGoals = 0;
  const previews = skills.map((skill): SkillBackfillPreview => {
    const rewarded = skill.goals.flatMap(goal =>
      goal.rewardRank !== null && goal.rewardXp !== null ? [{ rewardXp: goal.rewardXp }] : [],
    );
    const missing = skill.goals.filter(goal => goal.rewardRank === null && goal.rewardXp === null);
    pendingGoals += missing.length;

    return {
      skillId: skill.id,
      userId: skill.userId,
      rank: skill.rank,
      legacy: { level: skill.level, currentXp: skill.currentXp },
      completed: skill.goals.length,
      missingRewards: missing.length,
      before: computeProgress(rewarded),
      after: computeProgress([
        ...rewarded,
        ...missing.map(() => ({ rewardXp: XP_BY_RANK[skill.rank] })),
      ]),
    };
  });

  return { mismatchedGoals, partialRewards, pendingGoals, skills: previews };
}

/**
 * Fills missing rewards in one serializable transaction. Idempotent: a second
 * run updates nothing. Refuses to run while ownership or reward pairs are
 * inconsistent, leaving every row unchanged.
 */
export async function applyRewardBackfill(db: PrismaClient): Promise<BackfillResult> {
  return db.$transaction(async (tx) => {
    const mismatched = await countMismatchedGoals(tx);
    if (mismatched > 0)
      throw new Error(`Backfill refused: ${mismatched} goal(s) belong to another user's skill.`);

    const partial = await countPartialRewards(tx);
    if (partial > 0)
      throw new Error(`Backfill refused: ${partial} goal(s) have a partial reward pair.`);

    const byRank = { S: 0, A: 0, B: 0, C: 0 } satisfies Record<Rank, number>;
    for (const rank of RANKS) {
      const { count } = await tx.goal.updateMany({
        where: { isCompleted: true, rewardRank: null, rewardXp: null, skill: { rank } },
        data: { rewardRank: rank, rewardXp: XP_BY_RANK[rank] },
      });
      byRank[rank] = count;
    }

    const updated = RANKS.reduce((sum, rank) => sum + byRank[rank], 0);
    return { updated, byRank };
  }, { isolationLevel: "Serializable" });
}

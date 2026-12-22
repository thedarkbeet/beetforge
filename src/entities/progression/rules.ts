import type { Rank } from "../rank/types";

/**
 * Pure skill progression rules (docs/GAMIFICATION.md, decided in BF-04).
 * No Next.js, Prisma or UI imports: safe for server and browser code.
 */

/** Credited goals required for each level, at every rank. */
export const GOALS_PER_LEVEL = 4;

/** XP frozen on a goal at its first completion, by the skill rank at that time. */
export const XP_BY_RANK: Readonly<Record<Rank, number>> = {
  C: 25,
  B: 50,
  A: 75,
  S: 100,
};

/** A distinct credited goal of one skill, including completed archived goals. */
export type CreditedGoal = {
  /** Reward saved on the goal at its first completion. */
  rewardXp: number;
};

/** Matches the `Progress` DTO in docs/API.md. */
export type SkillProgress = {
  /** 1 + floor(credited / GOALS_PER_LEVEL). */
  level: number;
  /** Number of credited goals. */
  creditedGoals: number;
  /** Credited goals toward the next level: credited mod GOALS_PER_LEVEL. */
  goalsInLevel: number;
  goalsPerLevel: number;
  /** Sum of saved rewards. Never the current rate times the count. */
  totalSkillXp: number;
};

export function rewardXpForRank(rank: Rank): number {
  return XP_BY_RANK[rank];
}

/**
 * Computes the progress of one skill from its credited goals.
 * The caller passes each credited goal once; reopened goals are excluded.
 */
export function computeProgress(credited: readonly CreditedGoal[]): SkillProgress {
  let totalXp = 0;
  for (const goal of credited) {
    if (!Number.isSafeInteger(goal.rewardXp) || goal.rewardXp < 0)
      throw new RangeError(`Invalid rewardXp: ${goal.rewardXp}`);
    totalXp += goal.rewardXp;
  }

  return progressFromTotals(credited.length, totalXp);
}

/**
 * Same result from aggregates: the number of credited goals and the sum of
 * their saved rewards, e.g. from a grouped database query.
 */
export function progressFromTotals(creditedGoals: number, totalSkillXp: number): SkillProgress {
  if (!Number.isSafeInteger(creditedGoals) || creditedGoals < 0)
    throw new RangeError(`Invalid creditedGoals: ${creditedGoals}`);
  if (!Number.isSafeInteger(totalSkillXp) || totalSkillXp < 0)
    throw new RangeError(`Invalid totalSkillXp: ${totalSkillXp}`);

  return {
    level: 1 + Math.floor(creditedGoals / GOALS_PER_LEVEL),
    creditedGoals,
    goalsInLevel: creditedGoals % GOALS_PER_LEVEL,
    goalsPerLevel: GOALS_PER_LEVEL,
    totalSkillXp,
  };
}

/** Credited goals a fresh skill needs to enter `level` (level >= 1). */
export function goalsToReach(level: number): number {
  if (!Number.isSafeInteger(level) || level < 1)
    throw new RangeError(`Invalid level: ${level}`);
  return GOALS_PER_LEVEL * (level - 1);
}

import type { Rank } from "../../src/entities/rank/types";

import { describe, expect, it } from "vitest";

import {
  computeProgress,
  GOALS_PER_LEVEL,
  goalsToReach,
  progressFromTotals,
  rewardXpForRank,
  XP_BY_RANK,
} from "../../src/entities/progression/rules";

const RANKS: Rank[] = ["C", "B", "A", "S"];

function goals(count: number, rank: Rank) {
  return Array.from({ length: count }, () => ({ rewardXp: XP_BY_RANK[rank] }));
}

describe("reward rates", () => {
  it("matches the BF-04 decision", () => {
    expect(XP_BY_RANK).toEqual({ C: 25, B: 50, A: 75, S: 100 });
    expect(GOALS_PER_LEVEL).toBe(4);
    expect(RANKS.map(rewardXpForRank)).toEqual([25, 50, 75, 100]);
  });
});

describe("computeProgress at a constant rank", () => {
  // [credits, level, goalsInLevel]
  const cases: [number, number, number][] = [
    [0, 1, 0],
    [3, 1, 3],
    [4, 2, 0],
    [5, 2, 1],
    [16, 5, 0],
    [17, 5, 1],
    [36, 10, 0],
  ];

  for (const rank of RANKS) {
    it.each(cases)(`rank ${rank}: %i credits -> level %i, %i/4`, (credits, level, goalsInLevel) => {
      expect(computeProgress(goals(credits, rank))).toEqual({
        level,
        creditedGoals: credits,
        goalsInLevel,
        goalsPerLevel: 4,
        totalSkillXp: credits * XP_BY_RANK[rank],
      });
    });
  }

  it("matches the pace table totals", () => {
    expect(computeProgress(goals(16, "C")).totalSkillXp).toBe(400);
    expect(computeProgress(goals(36, "C")).totalSkillXp).toBe(900);
    expect(computeProgress(goals(16, "S")).totalSkillXp).toBe(1600);
    expect(computeProgress(goals(36, "S")).totalSkillXp).toBe(3600);
  });

  it("gives every rank the same level for the same credits", () => {
    const levels = RANKS.map(rank => computeProgress(goals(3, rank)));
    expect(new Set(levels.map(p => p.level))).toEqual(new Set([1]));
    expect(levels.map(p => p.totalSkillXp)).toEqual([75, 150, 225, 300]);
  });
});

describe("computeProgress with mixed ranks", () => {
  it("sums saved rewards instead of multiplying the current rate", () => {
    const credited = [...goals(2, "C"), ...goals(1, "A"), ...goals(2, "S")];
    expect(computeProgress(credited)).toMatchObject({
      level: 2,
      creditedGoals: 5,
      goalsInLevel: 1,
      totalSkillXp: 25 * 2 + 75 + 100 * 2,
    });
  });

  it("follows the GAMIFICATION worked example", () => {
    const first3 = goals(3, "B");
    const fourth = { rewardXp: XP_BY_RANK.B }; // frozen at B before the rank change to S

    expect(computeProgress(first3)).toMatchObject({ level: 1, goalsInLevel: 3, totalSkillXp: 150 });
    expect(computeProgress([...first3, fourth])).toMatchObject({ level: 2, goalsInLevel: 0, totalSkillXp: 200 });
    // Rank changed to S, fourth goal reopened.
    expect(computeProgress(first3)).toMatchObject({ level: 1, goalsInLevel: 3, totalSkillXp: 150 });
    // Completed again: the frozen 50 is restored, not 100.
    expect(computeProgress([...first3, fourth])).toMatchObject({ level: 2, goalsInLevel: 0, totalSkillXp: 200 });
    // A new fifth goal earns the current S rate.
    const fifth = { rewardXp: XP_BY_RANK.S };
    expect(computeProgress([...first3, fourth, fifth])).toMatchObject({ level: 2, goalsInLevel: 1, totalSkillXp: 300 });
  });
});

describe("reversal at a level boundary", () => {
  it("drops back one level when a credit is removed at the threshold", () => {
    const four = goals(4, "B");
    expect(computeProgress(four)).toMatchObject({ level: 2, goalsInLevel: 0, totalSkillXp: 200 });
    expect(computeProgress(four.slice(0, 3))).toMatchObject({ level: 1, goalsInLevel: 3, totalSkillXp: 150 });
  });

  it("is reversible at every threshold up to level 10", () => {
    for (let level = 2; level <= 10; level++) {
      const n = goalsToReach(level);
      expect(computeProgress(goals(n, "A")).level).toBe(level);
      expect(computeProgress(goals(n - 1, "A"))).toMatchObject({ level: level - 1, goalsInLevel: 3 });
    }
  });
});

describe("input validation", () => {
  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])("rejects rewardXp %s", (rewardXp) => {
    expect(() => computeProgress([{ rewardXp }])).toThrow(RangeError);
  });

  it("accepts a zero reward", () => {
    expect(computeProgress([{ rewardXp: 0 }])).toMatchObject({ creditedGoals: 1, totalSkillXp: 0 });
  });
});

describe("goalsToReach", () => {
  it.each([
    [1, 0],
    [2, 4],
    [5, 16],
    [10, 36],
  ])("level %i needs %i credits", (level, credits) => {
    expect(goalsToReach(level)).toBe(credits);
  });

  it.each([0, -1, 1.5])("rejects level %s", (level) => {
    expect(() => goalsToReach(level)).toThrow(RangeError);
  });
});

describe("progressFromTotals", () => {
  it("matches computeProgress for the same credited goals", () => {
    const credited = [...goals(3, "C"), ...goals(2, "S")];
    expect(progressFromTotals(5, 275)).toEqual(computeProgress(credited));
    expect(progressFromTotals(0, 0)).toEqual(computeProgress([]));
  });

  it.each([[-1, 0], [1.5, 0], [0, -1], [1, Number.NaN]])("rejects totals (%s, %s)", (count, xp) => {
    expect(() => progressFromTotals(count, xp)).toThrow(RangeError);
  });
});

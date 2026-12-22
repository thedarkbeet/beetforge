import { describe, expect, it } from "vitest";

import type { Skill } from "../../src/entities/rank/types";

import { summarizeCharacter } from "../../src/entities/character/summary";
import { progressFromTotals } from "../../src/entities/progression/rules";

function skill(id: string, credited: number, opts: { archivedCredits?: number; archived?: boolean; goals?: boolean[] } = {}): Skill {
  return {
    id,
    skillName: id,
    description: null,
    rank: "B",
    archivedAt: opts.archived ? "2026-12-22T00:00:00.000Z" : null,
    progress: { ...progressFromTotals(credited, credited * 50), archivedCredits: opts.archivedCredits ?? 0 },
    goals: (opts.goals ?? []).map((isCompleted, i) => ({ id: `${id}-${i}`, goalName: `goal ${i}`, isCompleted })),
  };
}

describe("summarizeCharacter", () => {
  it("is empty for a new account", () => {
    expect(summarizeCharacter([])).toEqual({ skills: 0, archivedSkills: 0, completedGoals: 0, archivedCompletedGoals: 0, openGoals: 0 });
  });

  it("matches the product example: two skills and one completion", () => {
    const networking = skill("networking", 1, { goals: [true, false] });
    const piano = skill("piano", 0, { goals: [false] });

    expect(summarizeCharacter([networking, piano])).toEqual({ skills: 2, archivedSkills: 0, completedGoals: 1, archivedCompletedGoals: 0, openGoals: 2 });
  });

  it("counts archived credit once, from progress rather than the visible goals", () => {
    // Three credits, one of them on an individually archived goal that is not listed.
    const active = skill("active", 3, { archivedCredits: 1, goals: [true, true, false] });
    // An archived skill's credits all count as archived, including its own archived goal.
    const archived = skill("archived", 2, { archivedCredits: 1, archived: true, goals: [true, false] });

    expect(summarizeCharacter([active, archived])).toEqual({ skills: 1, archivedSkills: 1, completedGoals: 5, archivedCompletedGoals: 3, openGoals: 1 });
  });
});

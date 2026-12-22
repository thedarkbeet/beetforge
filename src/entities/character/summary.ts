import type { Skill } from "@/src/entities/rank/types";

/** What the character panel shows (docs/PRODUCT.md, Character summary). No global level or XP. */
export type CharacterSummary = {
  /** Active skills. */
  skills: number;
  archivedSkills: number;
  /** Every credited goal, including archived goals and goals of archived skills. */
  completedGoals: number;
  /** The part of `completedGoals` hidden by an archive, explaining a shorter active list. */
  archivedCompletedGoals: number;
  /** Open, visible goals in active skills: the next things to do. */
  openGoals: number;
};

/**
 * Summarizes the account from the full skill list (`scope=all`). Credit comes
 * from each skill's server-derived progress, never from the length of a
 * filtered goal list.
 */
export function summarizeCharacter(skills: readonly Skill[]): CharacterSummary {
  const summary: CharacterSummary = { skills: 0, archivedSkills: 0, completedGoals: 0, archivedCompletedGoals: 0, openGoals: 0 };
  for (const skill of skills) {
    const { creditedGoals, archivedCredits } = skill.progress;
    summary.completedGoals += creditedGoals;
    if (skill.archivedAt) {
      summary.archivedSkills += 1;
      summary.archivedCompletedGoals += creditedGoals;
    }
    else {
      summary.skills += 1;
      summary.archivedCompletedGoals += archivedCredits;
      summary.openGoals += skill.goals.filter(goal => !goal.isCompleted).length;
    }
  }
  return summary;
}

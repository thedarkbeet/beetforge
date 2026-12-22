import type { SkillProgress } from "../progression/rules";

export type Rank = "S" | "A" | "B" | "C";

export type Goal = {
  id: string;
  goalName: string;
  isCompleted: boolean;
};

export type Skill = {
  id: string;
  skillName: string;
  description: string | null;
  rank: Rank;
  /** Derived by the server from credited goals (BF-07). */
  progress: SkillProgress;
  goals: Goal[];
};

/**
 * DTO for creating a new skill (no id, goals without id).
 * New goals always start open; completion is a separate action.
 */
export type NewGoal = {
  goalName: string;
};

export type NewSkill = {
  skillName: string;
  description: string;
  rank: Rank;
  goals: NewGoal[];
};

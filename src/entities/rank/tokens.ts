import type { Rank } from "./types";

export const rankColorToken: Record<Rank, "purple" | "red" | "lime" | "yellow"> = {
  S: "purple",
  A: "red",
  B: "lime",
  C: "yellow",
};

/** Selector wording from docs/PRODUCT.md: rank is the difficulty of mastering the skill. */
export const rankDifficulty: Record<Rank, string> = {
  S: "Exceptional challenge",
  A: "Hard",
  B: "Moderate",
  C: "Easy",
};

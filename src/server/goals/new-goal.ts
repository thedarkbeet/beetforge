import { GOAL_NAME_MAX, tooLong } from "@/src/entities/skill/limits";

/** A validation failure that names the offending input, e.g. `goals[1].goalName`. */
export type InputError = { field: string; error: string };

export type Parsed<T> = { ok: true; value: T } | ({ ok: false } & InputError);

export type NewGoalInput = { goalName: string };

/**
 * Validates one new goal (docs/API.md, NewGoal). Only `goalName` is accepted.
 * New goals always start open, so `isCompleted` is rejected rather than ignored
 * (BF-04), and so is any other field. `prefix` locates the goal in a larger body.
 */
export function parseNewGoal(value: unknown, prefix = ""): Parsed<NewGoalInput> {
  const at = (key: string) => (prefix ? `${prefix}.${key}` : key);

  if (typeof value !== "object" || value === null || Array.isArray(value))
    return { ok: false, field: prefix || "goalName", error: "Goal must be an object with a goalName" };

  if ("isCompleted" in value)
    return { ok: false, field: at("isCompleted"), error: "New goals always start open; complete them separately" };

  const unknown = Object.keys(value).find(key => key !== "goalName");
  if (unknown)
    return { ok: false, field: at(unknown), error: `Unknown goal field: ${unknown}` };

  const raw = (value as { goalName?: unknown }).goalName;
  const goalName = typeof raw === "string" ? raw.trim() : "";
  if (!goalName)
    return { ok: false, field: at("goalName"), error: "Goal name is required" };
  if (goalName.length > GOAL_NAME_MAX)
    return { ok: false, field: at("goalName"), error: tooLong("Goal name", GOAL_NAME_MAX) };

  return { ok: true, value: { goalName } };
}

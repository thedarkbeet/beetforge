import type { Rank } from "@/src/entities/rank/types";
import type { Parsed } from "@/src/server/goals/new-goal";

import { DESCRIPTION_MAX, SKILL_NAME_MAX, tooLong } from "@/src/entities/skill/limits";
import { prisma } from "@/src/lib/prisma";
import { findSkillView } from "@/src/server/skills/skill-view";

const RANKS: readonly Rank[] = ["S", "A", "B", "C"];
const EDITABLE = ["skillName", "description", "rank"] as const;

export type SkillEdit = { skillName?: string; description?: string | null; rank?: Rank };

export type SkillCommand = { kind: "edit"; edit: SkillEdit } | { kind: "archive"; archived: boolean };

/**
 * Parses a skill PATCH body: either `{"archived": boolean}` alone (BF-10) or
 * an edit (see `parseSkillEdit`).
 */
export function parseSkillCommand(body: unknown): Parsed<SkillCommand> {
  if (typeof body === "object" && body !== null && !Array.isArray(body) && "archived" in body) {
    const { archived, ...rest } = body as { archived: unknown };
    if (Object.keys(rest).length > 0)
      return { ok: false, field: "archived", error: "Send an archive command on its own" };
    if (typeof archived !== "boolean")
      return { ok: false, field: "archived", error: "archived must be true or false" };
    return { ok: true, value: { kind: "archive", archived } };
  }
  const edit = parseSkillEdit(body);
  return edit.ok ? { ok: true, value: { kind: "edit", edit: edit.value } } : edit;
}

/**
 * Parses a skill PATCH body (BF-09): one or more of `skillName`, `description`
 * (null or blank clears it) and `rank`. Omitted fields stay unchanged. Unknown
 * fields, an empty patch and invalid types are rejected.
 */
export function parseSkillEdit(body: unknown): Parsed<SkillEdit> {
  if (typeof body !== "object" || body === null || Array.isArray(body))
    return { ok: false, field: "", error: "Send a JSON object with the fields to change" };
  const input = body as Record<string, unknown>;
  const keys = Object.keys(input);

  const unknown = keys.find(key => !(EDITABLE as readonly string[]).includes(key));
  if (unknown)
    return { ok: false, field: unknown, error: `Unknown skill field: ${unknown}` };
  if (keys.length === 0)
    return { ok: false, field: "", error: "Nothing to change" };

  const edit: SkillEdit = {};
  if ("skillName" in input) {
    const skillName = typeof input.skillName === "string" ? input.skillName.trim() : "";
    if (!skillName)
      return { ok: false, field: "skillName", error: "Skill name is required" };
    if (skillName.length > SKILL_NAME_MAX)
      return { ok: false, field: "skillName", error: tooLong("Skill name", SKILL_NAME_MAX) };
    edit.skillName = skillName;
  }
  if ("description" in input) {
    if (input.description !== null && typeof input.description !== "string")
      return { ok: false, field: "description", error: "Description must be a string or null" };
    edit.description = input.description?.trim() || null;
    if (edit.description && edit.description.length > DESCRIPTION_MAX)
      return { ok: false, field: "description", error: tooLong("Description", DESCRIPTION_MAX) };
  }
  if ("rank" in input) {
    const rank = typeof input.rank === "string" ? input.rank.toUpperCase() as Rank : null;
    if (!rank || !RANKS.includes(rank))
      return { ok: false, field: "rank", error: "Invalid rank" };
    edit.rank = rank;
  }
  return { ok: true, value: edit };
}

export type SkillView = NonNullable<Awaited<ReturnType<typeof findSkillView>>>;

export type UpdateSkillOutcome
  = | { status: "ok"; skill: SkillView; changed: boolean }
    | { status: "not_found" }
    | { status: "archived" };

/**
 * Applies a skill command under the same row lock as goal changes.
 *
 * An edit's new rank affects only future awards: completed goals keep the
 * reward frozen at their first completion. An archived skill is read-only
 * until restored. Archiving and restoring change only the skill's own flag, so
 * each goal keeps its individual archive state and all credit survives.
 */
export async function updateSkill(userId: string, skillId: string, command: SkillCommand): Promise<UpdateSkillOutcome> {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Skill" WHERE id = ${skillId} AND "userId" = ${userId} FOR UPDATE`;
    if (locked.length === 0)
      return { status: "not_found" };

    const current = await tx.skill.findUniqueOrThrow({
      where: { id: skillId },
      select: { skillName: true, description: true, rank: true, archivedAt: true },
    });
    if (command.kind === "archive") {
      const changed = (current.archivedAt !== null) !== command.archived;
      if (changed)
        await tx.skill.update({ where: { id: skillId }, data: { archivedAt: command.archived ? new Date() : null } });
      return { status: "ok", skill: (await findSkillView(tx, skillId))!, changed };
    }

    if (current.archivedAt)
      return { status: "archived" };

    const { edit } = command;
    const changes = Object.fromEntries(
      Object.entries(edit).filter(([key, value]) => current[key as keyof SkillEdit] !== value),
    ) as SkillEdit;
    const changed = Object.keys(changes).length > 0;
    if (changed)
      await tx.skill.update({ where: { id: skillId }, data: changes });

    return { status: "ok", skill: (await findSkillView(tx, skillId))!, changed };
  });
}

import { NextResponse } from "next/server";

import { apiError } from "@/src/lib/api-errors";
import { getCurrentUser } from "@/src/lib/auth/sessions";
import { parseSkillEdit, updateSkill } from "@/src/server/skills/update-skill";

/** Edits a skill's name, description or rank (BF-09). */
export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ skillId: string }> },
) {
  try {
    const user = await getCurrentUser();
    if (!user)
      return apiError("UNAUTHORIZED", "Unauthorized");

    const { skillId } = await ctx.params;
    const parsed = parseSkillEdit(await req.json().catch(() => null));
    if (!parsed.ok)
      return apiError("INVALID_INPUT", parsed.error, parsed.field || undefined);

    const outcome = await updateSkill(user.id, skillId, parsed.value);
    if (outcome.status === "not_found")
      return apiError("NOT_FOUND", "Skill not found");
    if (outcome.status === "archived")
      return apiError("ARCHIVED_RESOURCE", "Restore the skill before changing it");

    return NextResponse.json({ skill: outcome.skill, changed: outcome.changed }, { status: 200 });
  }
  catch {
    return apiError("INTERNAL_ERROR", "server error");
  }
}

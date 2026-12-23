import { NextResponse } from "next/server";

import { apiError } from "@/src/lib/api-errors";
import { getCurrentUser } from "@/src/lib/auth/sessions";
import { logServerError } from "@/src/lib/server-log";
import { parseSkillCommand, updateSkill } from "@/src/server/skills/update-skill";

/** Edits a skill (BF-09) or archives and restores it (BF-10). */
export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ skillId: string }> },
) {
  try {
    const user = await getCurrentUser();
    if (!user)
      return apiError("UNAUTHORIZED", "Unauthorized");

    const { skillId } = await ctx.params;
    const parsed = parseSkillCommand(await req.json().catch(() => null));
    if (!parsed.ok)
      return apiError("INVALID_INPUT", parsed.error, parsed.field || undefined);

    const outcome = await updateSkill(user.id, skillId, parsed.value);
    if (outcome.status === "not_found")
      return apiError("NOT_FOUND", "Skill not found");
    if (outcome.status === "archived")
      return apiError("ARCHIVED_RESOURCE", "Restore the skill before changing it");

    return NextResponse.json({ skill: outcome.skill, changed: outcome.changed }, { status: 200 });
  }
  catch (error) {
    logServerError("skills.update", error);
    return apiError("INTERNAL_ERROR", "server error");
  }
}

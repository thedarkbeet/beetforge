import { NextResponse } from "next/server";

import { apiError } from "@/src/lib/api-errors";
import { getCurrentUser } from "@/src/lib/auth/sessions";
import { prisma } from "@/src/lib/prisma";
import { createSkillWithGoals, parseCreateSkill } from "@/src/server/skills/create-skill";
import { findSkillViews } from "@/src/server/skills/skill-view";

/** Creates a skill with optional initial goals atomically (BF-08). */
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user)
      return apiError("UNAUTHORIZED", "Unauthorized");

    const parsed = parseCreateSkill(await req.json().catch(() => null));
    if (!parsed.ok)
      return apiError("INVALID_INPUT", parsed.error, parsed.field);

    const skill = await createSkillWithGoals(user.id, parsed.value);
    return NextResponse.json({ skill }, { status: 201 });
  }
  catch {
    return apiError("INTERNAL_ERROR", "error creating skill");
  }
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const skills = await findSkillViews(prisma, { userId: user.id });
  return NextResponse.json({ skills }, { status: 200 });
}

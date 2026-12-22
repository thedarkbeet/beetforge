import { NextResponse } from "next/server";

import { apiError } from "@/src/lib/api-errors";
import { getCurrentUser } from "@/src/lib/auth/sessions";
import { prisma } from "@/src/lib/prisma";
import { goalViewSelect } from "@/src/server/goals/set-completion";
import { progressBySkill } from "@/src/server/progress";
import { createSkillWithGoals, parseCreateSkill, skillViewSelect } from "@/src/server/skills/create-skill";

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

  const skills = await prisma.skill.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    select: {
      ...skillViewSelect,
      goals: {
        orderBy: { createdAt: "asc" },
        select: goalViewSelect,
      },
    },
  });

  // Progress covers every credited goal, independent of the listed rows.
  const progress = await progressBySkill(prisma, skills.map(skill => skill.id));
  return NextResponse.json({
    skills: skills.map(skill => ({ ...skill, progress: progress.get(skill.id)! })),
  }, { status: 200 });
}

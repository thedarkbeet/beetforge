import { NextResponse } from "next/server";

import { apiError } from "@/src/lib/api-errors";
import { getCurrentUser } from "@/src/lib/auth/sessions";
import { prisma } from "@/src/lib/prisma";
import { logServerError } from "@/src/lib/server-log";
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
  catch (error) {
    logServerError("skills.create", error);
    return apiError("INTERNAL_ERROR", "error creating skill");
  }
}

const SCOPES = {
  active: { archivedAt: null },
  archived: { archivedAt: { not: null } },
  all: {},
} as const;

/** Lists skills; `scope` is active (default), archived or all (BF-10). */
export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const scope = new URL(req.url).searchParams.get("scope") ?? "active";
    if (!Object.hasOwn(SCOPES, scope))
      return apiError("INVALID_INPUT", "scope must be active, archived or all", "scope");

    const skills = await findSkillViews(prisma, { userId: user.id, ...SCOPES[scope as keyof typeof SCOPES] });
    return NextResponse.json({ skills }, { status: 200 });
  }
  catch (error) {
    logServerError("skills.list", error);
    return apiError("INTERNAL_ERROR", "server error");
  }
}

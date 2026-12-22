import { NextResponse } from "next/server";

import { progressFromTotals } from "@/src/entities/progression/rules";
import { getCurrentUser } from "@/src/lib/auth/sessions";
import { prisma } from "@/src/lib/prisma";
import { goalViewSelect } from "@/src/server/goals/set-completion";
import { progressBySkill } from "@/src/server/progress";

const skillViewSelect = {
  id: true,
  skillName: true,
  description: true,
  rank: true,
  archivedAt: true,
  createdAt: true,
} as const;

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const skillName = String(body?.skillName ?? "").trim();
    const description = body?.description != null ? String(body.description).trim() : null;
    const rank = String(body?.rank ?? "B").toUpperCase();

    if (!skillName) {
      return NextResponse.json({ error: "Skill name is required" }, { status: 400 });
    }

    if (!["S", "A", "B", "C"].includes(rank)) {
      return NextResponse.json({ error: "Invalid rank" }, { status: 400 });
    }

    const skill = await prisma.skill.create({
      data: {
        userId: user.id,
        skillName,
        description: description || null,
        rank: rank as any,
      },
      select: skillViewSelect,
    });

    // A new skill has no goals yet, so its progress is the initial state.
    return NextResponse.json({ skill: { ...skill, goals: [], progress: progressFromTotals(0, 0) } }, { status: 201 });
  }
  catch {
    return NextResponse.json({ error: "error creating skill" }, { status: 500 });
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

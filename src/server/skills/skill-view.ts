import type { Prisma, PrismaClient } from "@/src/generated/prisma/client";

import { goalViewSelect } from "@/src/server/goals/update-goal";
import { progressBySkill } from "@/src/server/progress";

type Db = PrismaClient | Prisma.TransactionClient;

export const skillViewSelect = {
  id: true,
  skillName: true,
  description: true,
  rank: true,
  archivedAt: true,
  createdAt: true,
  // Lists show individually unarchived goals, also inside an archived skill.
  goals: {
    where: { archivedAt: null },
    orderBy: { createdAt: "asc" },
    select: goalViewSelect,
  },
} as const satisfies Prisma.SkillSelect;

/**
 * Reads skills as `SkillView` (docs/API.md). Progress covers every credited
 * goal, independent of the listed rows. The caller scopes `where` to the user.
 */
export async function findSkillViews(db: Db, where: Prisma.SkillWhereInput) {
  const skills = await db.skill.findMany({ where, orderBy: { createdAt: "asc" }, select: skillViewSelect });
  const progress = await progressBySkill(db, skills.map(skill => skill.id));
  return skills.map(skill => ({ ...skill, progress: progress.get(skill.id)! }));
}

export async function findSkillView(db: Db, skillId: string) {
  const [skill] = await findSkillViews(db, { id: skillId });
  return skill;
}

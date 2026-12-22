/**
 * BF-05 rehearsal: additive migration plus reward backfill on synthetic
 * historical records in the disposable test database.
 */
import { readFileSync } from "node:fs";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { applyRewardBackfill, previewRewardBackfill } from "../../prisma/scripts/reward-backfill";
import { cleanupUserByEmail, testPrisma, uniqueEmail } from "../helpers/prisma";

type Rank = "S" | "A" | "B" | "C";

const emails: string[] = [];

async function createUser(prefix: string) {
  const email = uniqueEmail(prefix);
  emails.push(email);
  return testPrisma.user.create({ data: { email, passwordHash: "not-a-real-hash" } });
}

/** A skill as the pre-BF-05 code left it: legacy progress, rewardless completions. */
async function createHistoricalSkill(
  userId: string,
  rank: Rank,
  goals: { done: boolean; reward?: { rank: Rank; xp: number } }[],
  legacy = { level: 3, currentXp: 120 },
) {
  return testPrisma.skill.create({
    data: {
      userId,
      skillName: `${rank} skill`,
      rank,
      ...legacy,
      goals: {
        create: goals.map((goal, i) => ({
          userId,
          goalName: `goal ${i}`,
          isCompleted: goal.done,
          rewardRank: goal.reward?.rank ?? null,
          rewardXp: goal.reward?.xp ?? null,
        })),
      },
    },
    include: { goals: { orderBy: { goalName: "asc" } } },
  });
}

function goalsOf(skillId: string) {
  return testPrisma.goal.findMany({
    where: { skillId },
    orderBy: { goalName: "asc" },
    select: { id: true, isCompleted: true, completedAt: true, rewardRank: true, rewardXp: true, updatedAt: true },
  });
}

async function previewOf(skillId: string) {
  const preview = await previewRewardBackfill(testPrisma);
  return preview.skills.find(skill => skill.skillId === skillId)!;
}

afterAll(async () => {
  for (const email of emails)
    await cleanupUserByEmail(email);
  await testPrisma.$disconnect();
});

describe("migration 20261222032853_goal_rewards_and_archive", () => {
  it("is applied and leaves existing columns intact", async () => {
    const columns = await testPrisma.$queryRaw<{ table_name: string; column_name: string; is_nullable: string }[]>`
      SELECT table_name, column_name, is_nullable FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name IN ('Skill', 'Goal')`;
    const names = (table: string) => columns.filter(c => c.table_name === table).map(c => c.column_name);

    expect(names("Goal")).toEqual(expect.arrayContaining(
      ["isCompleted", "userId", "completedAt", "rewardRank", "rewardXp", "archivedAt"],
    ));
    expect(names("Skill")).toEqual(expect.arrayContaining(["level", "currentXp", "nextLevelXp", "archivedAt"]));

    const added = columns.filter(c => ["completedAt", "rewardRank", "rewardXp", "archivedAt"].includes(c.column_name));
    expect(added).toHaveLength(5);
    expect(added.every(c => c.is_nullable === "YES")).toBe(true);
  });

  it("rollback script drops only the added columns (rehearsed inside a rolled-back transaction)", async () => {
    const sql = readFileSync("prisma/rollback/20261222032853_goal_rewards_and_archive.down.sql", "utf8");
    const statements = sql
      .split("\n")
      .filter(line => !line.trim().startsWith("--"))
      .join("\n")
      .split(";")
      .map(statement => statement.trim())
      .filter(statement => statement && !/^(?:BEGIN|COMMIT)$/i.test(statement));
    expect(statements).toHaveLength(3);

    const sentinel = new Error("rollback rehearsal");
    await expect(testPrisma.$transaction(async (tx) => {
      for (const statement of statements)
        await tx.$executeRawUnsafe(statement);
      const left = await tx.$queryRaw<{ column_name: string }[]>`
        SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name IN ('Skill', 'Goal')
          AND column_name IN ('completedAt', 'rewardRank', 'rewardXp', 'archivedAt')`;
      expect(left).toEqual([]);
      throw sentinel;
    })).rejects.toBe(sentinel);

    const restored = await testPrisma.$queryRaw<{ count: number }[]>`
      SELECT COUNT(*)::int AS count FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'Goal' AND column_name = 'rewardXp'`;
    expect(restored[0].count).toBe(1);
  });
});

describe("reward backfill", () => {
  let userId: string;

  beforeAll(async () => {
    userId = (await createUser("backfill")).id;
  });

  beforeEach(async () => {
    await testPrisma.skill.deleteMany({ where: { userId } });
  });

  it("previews per-skill differences without writing", async () => {
    const skill = await createHistoricalSkill(userId, "B", [
      { done: true },
      { done: true },
      { done: true },
      { done: true },
      { done: false },
    ], { level: 5, currentXp: 450 });
    const before = await goalsOf(skill.id);

    const preview = await previewOf(skill.id);

    expect(preview).toMatchObject({
      rank: "B",
      legacy: { level: 5, currentXp: 450 },
      completed: 4,
      missingRewards: 4,
      before: { level: 1, totalXp: 0 },
      after: { level: 2, goalsInLevel: 0, totalXp: 200 },
    });
    expect(await goalsOf(skill.id)).toEqual(before);
  });

  it("fills missing rewards from the current rank and changes nothing on a second run", async () => {
    const c = await createHistoricalSkill(userId, "C", [{ done: true }, { done: true }, { done: false }]);
    const s = await createHistoricalSkill(userId, "S", [
      { done: true },
      // Frozen earlier at C before a rank change: must keep 25.
      { done: true, reward: { rank: "C", xp: 25 } },
      // Reopened goal with a dormant reward: stays open and keeps it.
      { done: false, reward: { rank: "A", xp: 75 } },
    ]);

    await applyRewardBackfill(testPrisma);

    expect(await goalsOf(c.id)).toMatchObject([
      { isCompleted: true, completedAt: null, rewardRank: "C", rewardXp: 25 },
      { isCompleted: true, completedAt: null, rewardRank: "C", rewardXp: 25 },
      { isCompleted: false, completedAt: null, rewardRank: null, rewardXp: null },
    ]);
    expect(await goalsOf(s.id)).toMatchObject([
      { isCompleted: true, rewardRank: "S", rewardXp: 100 },
      { isCompleted: true, rewardRank: "C", rewardXp: 25 },
      { isCompleted: false, rewardRank: "A", rewardXp: 75 },
    ]);
    expect((await previewOf(s.id)).after).toMatchObject({ level: 1, goalsInLevel: 2, totalXp: 125 });

    // Legacy progress is kept for comparison and rollback.
    expect(await testPrisma.skill.findUnique({ where: { id: c.id }, select: { level: true, currentXp: true } }))
      .toEqual({ level: 3, currentXp: 120 });

    const afterFirst = [...await goalsOf(c.id), ...await goalsOf(s.id)];
    await applyRewardBackfill(testPrisma);
    expect([...await goalsOf(c.id), ...await goalsOf(s.id)]).toEqual(afterFirst);
    expect((await previewOf(c.id)).missingRewards).toBe(0);
  });

  it("refuses to run with a partial reward pair and leaves every row unchanged", async () => {
    const skill = await createHistoricalSkill(userId, "A", [{ done: true }, { done: true }]);
    await testPrisma.goal.update({ where: { id: skill.goals[1].id }, data: { rewardXp: 75 } });
    const before = await goalsOf(skill.id);

    await expect(applyRewardBackfill(testPrisma)).rejects.toThrow(/partial reward pair/);
    expect(await goalsOf(skill.id)).toEqual(before);
  });

  it("refuses to run when a goal belongs to another user's skill", async () => {
    const other = await createUser("backfill-other");
    const skill = await createHistoricalSkill(userId, "B", [{ done: true }, { done: true }]);
    await testPrisma.goal.update({ where: { id: skill.goals[0].id }, data: { userId: other.id } });
    const before = await goalsOf(skill.id);

    expect((await previewRewardBackfill(testPrisma)).mismatchedGoals).toBeGreaterThan(0);
    await expect(applyRewardBackfill(testPrisma)).rejects.toThrow(/another user's skill/);
    expect(await goalsOf(skill.id)).toEqual(before);

    await testPrisma.goal.delete({ where: { id: skill.goals[0].id } });
  });
});

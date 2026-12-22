/**
 * BF-05 and BF-07 rehearsals in the disposable test database: the additive
 * migration, the reward backfill on synthetic historical records and the
 * integrity constraints that follow it.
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

const REWARDS_MIGRATION = "20261222032853_goal_rewards_and_archive";
const CONSTRAINTS_MIGRATION = "20261222120000_goal_reward_constraints";
const CONSTRAINTS = [
  "Goal_reward_pair_check",
  "Goal_reward_xp_positive_check",
  "Goal_completed_reward_check",
  "Goal_open_completed_at_check",
];

/** SQL statements of a migration or rollback file, without comments and BEGIN/COMMIT. */
function sqlStatements(path: string): string[] {
  return readFileSync(path, "utf8")
    .split("\n")
    .filter(line => !line.trim().startsWith("--"))
    .join("\n")
    .split(";")
    .map(statement => statement.trim())
    .filter(statement => statement && !/^(?:BEGIN|COMMIT)$/i.test(statement));
}

/** Runs statements inside a transaction that is always rolled back. */
async function rehearseInRolledBackTransaction(statements: string[], check: (tx: typeof testPrisma) => Promise<void>) {
  const sentinel = new Error("rollback rehearsal");
  await expect(testPrisma.$transaction(async (tx) => {
    for (const statement of statements)
      await tx.$executeRawUnsafe(statement);
    await check(tx as typeof testPrisma);
    throw sentinel;
  })).rejects.toBe(sentinel);
}

async function presentConstraints(db: typeof testPrisma = testPrisma): Promise<string[]> {
  const rows = await db.$queryRaw<{ conname: string }[]>`
    SELECT conname FROM pg_constraint WHERE conrelid = '"Goal"'::regclass AND contype = 'c' ORDER BY conname`;
  return rows.map(row => row.conname);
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

describe(`migration ${REWARDS_MIGRATION}`, () => {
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
    const statements = sqlStatements(`prisma/rollback/${REWARDS_MIGRATION}.down.sql`);
    expect(statements).toHaveLength(3);

    await rehearseInRolledBackTransaction(statements, async (tx) => {
      const left = await tx.$queryRaw<{ column_name: string }[]>`
        SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name IN ('Skill', 'Goal')
          AND column_name IN ('completedAt', 'rewardRank', 'rewardXp', 'archivedAt')`;
      expect(left).toEqual([]);
    });

    const restored = await testPrisma.$queryRaw<{ count: number }[]>`
      SELECT COUNT(*)::int AS count FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'Goal' AND column_name = 'rewardXp'`;
    expect(restored[0].count).toBe(1);
  });
});

// Historical rows (completed without a reward, partial pairs) are only
// possible before the BF-07 constraints, so this block runs on that schema
// state and restores the constraints from the migration file afterwards.
describe("reward backfill on the pre-constraint schema", () => {
  let userId: string;

  beforeAll(async () => {
    for (const name of CONSTRAINTS)
      await testPrisma.$executeRawUnsafe(`ALTER TABLE "Goal" DROP CONSTRAINT IF EXISTS "${name}"`);
    userId = (await createUser("backfill")).id;
  });

  afterAll(async () => {
    await testPrisma.skill.deleteMany({ where: { userId } });
    for (const statement of sqlStatements(`prisma/migrations/${CONSTRAINTS_MIGRATION}/migration.sql`))
      await testPrisma.$executeRawUnsafe(statement);
    expect(await presentConstraints()).toEqual([...CONSTRAINTS].sort());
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
      before: { level: 1, totalSkillXp: 0 },
      after: { level: 2, goalsInLevel: 0, totalSkillXp: 200 },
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
    expect((await previewOf(s.id)).after).toMatchObject({ level: 1, goalsInLevel: 2, totalSkillXp: 125 });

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

describe(`migration ${CONSTRAINTS_MIGRATION}`, () => {
  let userId: string;
  let skillId: string;

  beforeAll(async () => {
    userId = (await createUser("constraints")).id;
    skillId = (await createHistoricalSkill(userId, "B", [])).id;
  });

  it("backfills like applyRewardBackfill before adding constraints", async () => {
    const backfill = sqlStatements(`prisma/migrations/${CONSTRAINTS_MIGRATION}/migration.sql`)
      .filter(statement => statement.startsWith("UPDATE"));
    expect(backfill).toHaveLength(1);

    await rehearseInRolledBackTransaction([
      ...CONSTRAINTS.map(name => `ALTER TABLE "Goal" DROP CONSTRAINT "${name}"`),
      `INSERT INTO "Goal" ("id", "userId", "skillId", "goalName", "isCompleted", "updatedAt")
       VALUES ('legacy_done', '${userId}', '${skillId}', 'legacy', true, now()),
              ('legacy_open', '${userId}', '${skillId}', 'open', false, now())`,
      backfill[0],
      backfill[0],
    ], async (tx) => {
      const rows = await tx.goal.findMany({
        where: { skillId },
        orderBy: { id: "asc" },
        select: { id: true, rewardRank: true, rewardXp: true, completedAt: true },
      });
      expect(rows).toEqual([
        { id: "legacy_done", rewardRank: "B", rewardXp: 50, completedAt: null },
        { id: "legacy_open", rewardRank: null, rewardXp: null, completedAt: null },
      ]);
    });
  });

  it.each([
    ["a completed goal without a reward", { isCompleted: true }],
    ["a partial reward pair", { rewardXp: 50 }],
    ["a non-positive reward", { rewardRank: "B" as const, rewardXp: 0 }],
    ["an open goal with a completion time", { completedAt: new Date() }],
  ])("rejects %s", async (_label, data) => {
    await expect(testPrisma.goal.create({ data: { userId, skillId, goalName: "invalid", ...data } }))
      .rejects
      .toThrow();
    expect(await testPrisma.goal.count({ where: { skillId } })).toBe(0);
  });

  it("accepts a completed goal with a reward and a reopened goal with a dormant reward", async () => {
    await testPrisma.goal.createMany({
      data: [
        { userId, skillId, goalName: "done", isCompleted: true, completedAt: new Date(), rewardRank: "B", rewardXp: 50 },
        { userId, skillId, goalName: "reopened", isCompleted: false, rewardRank: "S", rewardXp: 100 },
      ],
    });
    expect(await testPrisma.goal.count({ where: { skillId } })).toBe(2);
  });

  it("rollback script drops only the constraints (rehearsed inside a rolled-back transaction)", async () => {
    const statements = sqlStatements(`prisma/rollback/${CONSTRAINTS_MIGRATION}.down.sql`);
    expect(statements).toHaveLength(2);

    await rehearseInRolledBackTransaction(statements, async (tx) => {
      expect(await presentConstraints(tx)).toEqual([]);
    });
    expect(await presentConstraints()).toEqual([...CONSTRAINTS].sort());
  });
});
